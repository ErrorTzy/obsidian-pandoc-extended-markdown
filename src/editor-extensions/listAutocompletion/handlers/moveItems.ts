import { EditorSelection, SelectionRange } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';
import { getIndentColumns } from '../../../shared/blocks/indentation';
import type { TaskState } from '../../../shared/lists/taskCheckbox';
import {
    findChildBlock,
    findNodeAtLine,
    findPreviousNode,
    getContinuationLines,
    getNextOrdinal,
    ListNode,
    ListOwner,
    SiblingGroup
} from '../utils/listChunk';
import { dispatchListEdit, getPosition } from '../utils/listEdit';
import { getContentOffset, getLineIndent, hasLabel, isEmptyItem, parseListItem } from '../utils/listItem';
import {
    formatMarker,
    getNewItemCursorOffset,
    getNewTaskState,
    MarkerType
} from '../utils/markerType';
import { renumberSiblings } from '../utils/renumbering';
import { getNextUnorderedMarker, resolveMarkerTypeAtDepth } from '../utils/targetMarkerType';

/** What an item is indented by, unless it joins others. */
const DEFAULT_INDENT = '    ';

export type MoveDirection = 'indent' | 'outdent';

interface ItemMove extends ListOwner {
    /** The siblings which the item joins, and with them its new depth and marker. */
    target: SiblingGroup;
    targetIndent: string;
    /** The lines of text below the item, which move along. */
    continuationLines: number[];
}

/**
 * Move items by one depth, without their children, and give them the marker of the new depth.
 * Items without a parent cannot move out, so they stay as they are.
 *
 * @param owners - The items to move, in the order of their lines
 */
export function moveItems(
    view: EditorView,
    lines: string[],
    owners: readonly ListOwner[],
    direction: MoveDirection,
    settings: PandocExtendedMarkdownSettings
): void {
    const moves = planMoves(lines, owners, direction, settings);
    if (moves.size === 0) {
        return;
    }

    const nextLines = [...lines];
    const ordinals = new Map<string, number>();
    for (const move of moves.values()) {
        const { node, targetIndent, continuationLines } = move;
        const marker = formatMovedMarker(move, ordinals, settings);
        nextLines[node.lineIndex] =
            `${targetIndent}${marker}${lines[node.lineIndex].slice(getContentOffset(node))}`;
        for (const lineIndex of continuationLines) {
            nextLines[lineIndex] = `${targetIndent}${removeIndent(lines[lineIndex], node)}`;
        }
    }

    if (settings.autoRenumberLists) {
        renumberSiblings(nextLines, [...moves.values()].flatMap(({ node, target }) => [
            { ...target, aroundLineIndex: node.lineIndex },
            { ...node, aroundLineIndex: node.lineIndex }
        ]), settings);
    }

    dispatchListEdit(view, nextLines, getMovedSelection(view, nextLines, moves, settings));
}

/** Remove the indentation of an item from a line below it, even if one has tabs and one has spaces. */
function removeIndent(line: string, { indent, indentColumns }: ListNode): string {
    if (line.startsWith(indent)) {
        return line.slice(indent.length);
    }
    const lineIndent = getLineIndent(line);
    const columns = getIndentColumns(lineIndent) - indentColumns;
    return `${' '.repeat(columns)}${line.slice(lineIndent.length)}`;
}

/** Decide where each item goes, by its line. */
function planMoves(
    lines: string[],
    owners: readonly ListOwner[],
    direction: MoveDirection,
    settings: PandocExtendedMarkdownSettings
): Map<number, ItemMove> {
    const moves = new Map<number, ItemMove>();
    for (const owner of owners) {
        const { chunk, node } = owner;
        const parent = findNodeAtLine(chunk, node.parentLineIndex);
        if (direction === 'outdent' && !parent) {
            continue;
        }

        const depth = direction === 'indent' ? node.depth + 1 : node.depth - 1;
        const joined = direction === 'indent' ? findChildBlock(lines, owner) : parent;
        // A selected parent moves by one depth as well, and keeps its children.
        const movedParent = parent && moves.get(parent.lineIndex);
        const newParentLineIndex = movedParent
            ? movedParent.node.lineIndex
            : findPreviousNode(chunk, node.lineIndex, other => other.depth === depth - 1)?.lineIndex;
        const joinedMarkerType = joined?.markerType ??
            (movedParent ? getMarkerTypeBelow(movedParent.target.markerType, node, settings) : null);

        moves.set(node.lineIndex, {
            chunk,
            node,
            target: {
                depth,
                parentLineIndex: newParentLineIndex ?? null,
                markerType: resolveMovedMarkerType(owner, depth, joinedMarkerType, settings)
            },
            targetIndent: joined?.indent ?? `${node.indent}${DEFAULT_INDENT}`,
            continuationLines: getContinuationLines(lines, owner)
        });
    }
    return moves;
}

function resolveMovedMarkerType(
    { chunk, node }: ListOwner,
    depth: number,
    joinedMarkerType: MarkerType | null,
    settings: PandocExtendedMarkdownSettings
): MarkerType {
    const keepsMarker = node.markerType.kind === 'ordered' &&
        !settings.enableOrderedListMarkerCycling &&
        !joinedMarkerType;
    const markerType = keepsMarker
        ? node.markerType
        : resolveMarkerTypeAtDepth(
            chunk, node.lineIndex, depth, node.markerType, joinedMarkerType, settings);
    // A label stays, as something can refer to it.
    return hasLabel(node) && markerType.kind !== 'ordered' && markerType.kind === node.kind
        ? { ...markerType, marker: node.marker }
        : markerType;
}

/** Get the marker of an item whose parent moves along, if it depends on that of the parent. */
function getMarkerTypeBelow(
    parentMarkerType: MarkerType,
    { markerType }: ListNode,
    settings: PandocExtendedMarkdownSettings
): MarkerType | null {
    if (markerType.kind === 'definition' && parentMarkerType.kind === 'definition') {
        return parentMarkerType;
    }
    if (markerType.kind !== 'unordered' || parentMarkerType.kind !== 'unordered') {
        return null;
    }
    return settings.enableUnorderedListMarkerCycling
        ? { ...markerType, marker: getNextUnorderedMarker(parentMarkerType.marker, settings) }
        : markerType;
}

/** @param ordinals - The numbers of the items which moved before this one, by their siblings */
function formatMovedMarker(
    { chunk, node, target }: ItemMove,
    ordinals: Map<string, number>,
    settings: PandocExtendedMarkdownSettings
): string {
    const { markerType } = target;
    const taskState = getMovedTaskState(node, markerType);
    if (markerType.kind !== 'ordered') {
        return formatMarker(markerType, 0, taskState);
    }

    const key = [chunk.startIndex, target.depth, target.parentLineIndex, markerType.style].join(' ');
    const previousOrdinal = ordinals.get(key);
    const nextOrdinal = previousOrdinal === undefined
        ? getNextOrdinal(chunk, node.lineIndex, target)
        : previousOrdinal + 1;
    const ordinal = settings.autoRenumberLists ? nextOrdinal : node.ordinal ?? nextOrdinal;
    ordinals.set(key, ordinal);
    return formatMarker(markerType, ordinal, taskState);
}

/** Only an item with text stays checked, as an empty one is like a new item. */
function getMovedTaskState(node: ListNode, targetMarkerType: MarkerType): TaskState {
    return targetMarkerType.taskState === null || node.taskState === null || isEmptyItem(node)
        ? getNewTaskState(targetMarkerType)
        : node.taskState;
}

/** Keep the selection at the text where it was, and a cursor out of the marker. */
function getMovedSelection(
    view: EditorView,
    nextLines: string[],
    moves: ReadonlyMap<number, ItemMove>,
    settings: PandocExtendedMarkdownSettings
): SelectionRange {
    const { main } = view.state.selection;
    const getMovedPosition = (position: number): number => {
        const line = view.state.doc.lineAt(position);
        const lineIndex = line.number - 1;
        const nextLine = nextLines[lineIndex];
        const move = moves.get(lineIndex);
        const offset = position - line.from;
        // The end of a line stays, so what is before the text grows by what the line grows by.
        const growth = nextLine.length - line.text.length;
        const contentOffset = getTextOffset(line.text, settings);

        let nextOffset = offset + growth;
        if (main.empty && move && !keepsLabel(move)) {
            nextOffset = move.node.content === ''
                ? getNewItemCursorOffset(nextLine, move.target.markerType)
                : Math.max(nextOffset, contentOffset + growth);
        } else if (!main.empty && offset < contentOffset) {
            nextOffset = Math.min(offset, contentOffset + growth);
        }
        return getPosition(nextLines, lineIndex, Math.max(0, nextOffset));
    };
    return EditorSelection.range(getMovedPosition(main.anchor), getMovedPosition(main.head));
}

/** Whether the marker with its label stays, so that the cursor can stay in it, as in `(@|)`. */
function keepsLabel({ node, target: { markerType } }: ItemMove): boolean {
    return hasLabel(node) && markerType.kind !== 'ordered' && markerType.marker === node.marker;
}

function getTextOffset(line: string, settings: PandocExtendedMarkdownSettings): number {
    const item = parseListItem(line, settings);
    return item ? getContentOffset(item) : line.length - line.trimStart().length;
}
