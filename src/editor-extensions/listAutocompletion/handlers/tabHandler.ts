import { EditorSelection, SelectionRange } from '@codemirror/state';
import { EditorView, KeyBinding } from '@codemirror/view';
import type { PandocExtendedMarkdownSettings } from '../../../core/settings';
import { formatOrderedListMarker } from '../../../shared/utils/orderedListMarkers';
import { dispatchListEdit, getPosition } from '../utils/listEdit';
import { renumberOrderedGroups } from '../utils/orderedSiblingRenumbering';
import {
    hasEnabledStandardListOwnerCandidate,
    showListAutocompletionError
} from '../utils/debugNotice';
import { resolveSettings, SettingsProvider } from '../types';
import {
    addIndentLevel,
    findExplicitChildBlock,
    findNearestNodeAtDepth,
    findNodeAtLine,
    findTargetParentLineIndex,
    formatMarkerPrefix,
    formatNonOrderedMarker,
    getDirectContinuationLineIndices,
    getMovedTaskState,
    getPreviousSiblingOrdinal,
    removeIndentLevel,
    resolveFallbackUnorderedMarker,
    resolveListOwnerAtLine,
    resolveMarkerTypeForDepth,
    parseStructuralListItem,
    StandardListChunk,
    StandardListMarkerType,
    StandardListNode
} from '../utils/standardListStructure';

type MoveDirection = 'indent' | 'outdent';

interface OwnerMove {
    owner: StandardListNode;
    chunk: StandardListChunk;
    targetDepth: number;
    targetIndent: string;
    targetMarkerType: StandardListMarkerType;
    targetParentLineIndex: number | null;
    lineIndices: number[];
}

interface MovedOrderedOwner {
    lineIndex: number;
    targetDepth: number;
    targetParentLineIndex: number | null;
    markerType: StandardListMarkerType;
    ordinal: number;
}

export function createTabHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Tab',
        run: (view: EditorView): boolean => {
            return moveTouchedOwners(view, 'indent', resolveSettings(settingsProvider));
        }
    };
}

export function createShiftTabHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Shift-Tab',
        run: (view: EditorView): boolean => {
            return moveTouchedOwners(view, 'outdent', resolveSettings(settingsProvider));
        }
    };
}

function moveTouchedOwners(
    view: EditorView,
    direction: MoveDirection,
    settings: PandocExtendedMarkdownSettings
): boolean {
    const state = view.state;
    const lines = state.doc.toString().split('\n');
    const selection = state.selection.main;
    const ownerContexts = selection.empty
        ? collectSingleOwner(lines, state.doc.lineAt(selection.from).number - 1, settings)
        : collectSelectedOwners(lines, selection.from, selection.to, view, settings);

    if (ownerContexts.length === 0) {
        return shouldReportMissingOwner(lines, view, selection.from, selection.to, settings)
            ? showListAutocompletionError(
                'The touched structural list item could not be resolved to an owner.',
                state.doc.lineAt(selection.from).number
            )
            : false;
    }

    const moves = buildOwnerMoves(lines, ownerContexts, direction, settings);
    if (moves.length === 0) {
        return showListAutocompletionError(
            'No valid structural list owner move could be built.',
            state.doc.lineAt(selection.from).number
        );
    }

    const movedOrderedOwners: MovedOrderedOwner[] = [];
    const nextLines = [...lines];
    for (const move of moves) {
        applyOwnerMove(lines, nextLines, move, settings, movedOrderedOwners);
    }

    applyExpectedRenumbering(nextLines, moves, settings);

    if (nextLines.some((line, index) => line !== lines[index])) {
        dispatchListEdit(view, nextLines, getMovedSelection(view, nextLines, moves, settings));
    }

    return true;
}

function shouldReportMissingOwner(
    lines: string[],
    view: EditorView,
    selectionFrom: number,
    selectionTo: number,
    settings: PandocExtendedMarkdownSettings
): boolean {
    const fromLine = view.state.doc.lineAt(selectionFrom);
    const toLine = view.state.doc.lineAt(Math.max(selectionFrom, selectionTo - 1));

    return hasEnabledStandardListOwnerCandidate(
        lines, fromLine.number - 1, settings, toLine.number - 1);
}

function collectSingleOwner(
    lines: string[],
    lineIndex: number,
    settings: PandocExtendedMarkdownSettings
): Array<ReturnType<typeof resolveListOwnerAtLine> & {}> {
    const owner = resolveListOwnerAtLine(lines, lineIndex, settings);
    return owner ? [owner] : [];
}

function collectSelectedOwners(
    lines: string[],
    selectionFrom: number,
    selectionTo: number,
    view: EditorView,
    settings: PandocExtendedMarkdownSettings
): Array<ReturnType<typeof resolveListOwnerAtLine> & {}> {
    const fromLine = view.state.doc.lineAt(selectionFrom);
    const toLine = view.state.doc.lineAt(Math.max(selectionFrom, selectionTo - 1));
    const owners = new Map<number, NonNullable<ReturnType<typeof resolveListOwnerAtLine>>>();
    let chunk: StandardListChunk | undefined;

    for (let lineNumber = fromLine.number; lineNumber <= toLine.number; lineNumber++) {
        const context = resolveListOwnerAtLine(lines, lineNumber - 1, settings, chunk);
        if (context) {
            chunk = context.chunk;
            owners.set(context.owner.lineIndex, context);
        }
    }

    return [...owners.values()].sort((left, right) => left.owner.lineIndex - right.owner.lineIndex);
}

function buildOwnerMoves(
    lines: string[],
    ownerContexts: Array<NonNullable<ReturnType<typeof resolveListOwnerAtLine>>>,
    direction: MoveDirection,
    settings: PandocExtendedMarkdownSettings
): OwnerMove[] {
    const plannedMoves = new Map<number, OwnerMove>();

    for (const ownerContext of ownerContexts) {
        const { owner, chunk } = ownerContext;
        const targetDepth = direction === 'indent' ? owner.depth + 1 : owner.depth - 1;
        if (targetDepth < 1) {
            continue;
        }

        const explicitChild = direction === 'indent'
            ? findExplicitChildBlock(lines, owner, settings, chunk.markers)
            : null;
        const explicitParent = direction === 'outdent'
            ? findNodeAtLine(chunk, owner.parentLineIndex)
            : null;
        const movedParent = findMovedParentMove(plannedMoves, owner, targetDepth);
        const targetIndent = direction === 'indent'
            ? explicitChild?.indent ?? addIndentLevel(owner.indent)
            : explicitParent?.indent ??
                findNearestNodeAtDepth(chunk, owner.lineIndex, targetDepth)?.indent ??
                removeIndentLevel(owner.indent);
        const explicitMarkerType = explicitChild?.markerType ??
            explicitParent?.markerType ??
            resolveMovedParentChildMarkerType(movedParent, owner, settings);
        const targetMarkerType = resolveTargetMarkerType(chunk, owner, targetDepth, settings, explicitMarkerType);
        const targetParentLineIndex = movedParent?.owner.lineIndex ??
            findTargetParentLineIndex(chunk, owner.lineIndex, targetDepth);

        plannedMoves.set(owner.lineIndex, {
            owner,
            chunk,
            targetDepth,
            targetIndent,
            targetMarkerType,
            targetParentLineIndex,
            lineIndices: [
                owner.lineIndex,
                ...getDirectContinuationLineIndices(lines, owner, settings)
            ]
        });
    }

    return [...plannedMoves.values()];
}

function resolveTargetMarkerType(
    chunk: StandardListChunk,
    owner: StandardListNode,
    targetDepth: number,
    settings: PandocExtendedMarkdownSettings,
    explicitMarkerType: StandardListMarkerType | null
): StandardListMarkerType {
    if (
        owner.markerType.kind === 'ordered' &&
        !settings.enableOrderedListMarkerCycling &&
        !explicitMarkerType
    ) {
        return owner.markerType;
    }

    return resolveMarkerTypeForDepth(
        chunk,
        owner.lineIndex,
        targetDepth,
        settings,
        {
            explicitMarkerType,
            fallbackMarkerType: owner.markerType
        }
    );
}

function applyOwnerMove(
    originalLines: string[],
    nextLines: string[],
    move: OwnerMove,
    settings: PandocExtendedMarkdownSettings,
    movedOrderedOwners: MovedOrderedOwner[]
): void {
    const owner = move.owner;
    const marker = formatMovedMarker(move, settings, movedOrderedOwners);
    const ownerLine = originalLines[owner.lineIndex];
    const markerEnd = owner.indent.length + owner.marker.length + owner.spaces.length;
    nextLines[owner.lineIndex] = `${move.targetIndent}${marker}${ownerLine.slice(markerEnd)}`;

    for (const lineIndex of move.lineIndices) {
        if (lineIndex === owner.lineIndex) {
            continue;
        }

        nextLines[lineIndex] = `${move.targetIndent}${originalLines[lineIndex].slice(owner.indent.length)}`;
    }
}

function formatMovedMarker(
    move: OwnerMove,
    settings: PandocExtendedMarkdownSettings,
    movedOrderedOwners: MovedOrderedOwner[]
): string {
    if (move.targetMarkerType.kind !== 'ordered') {
        return formatMarkerPrefix(
            formatNonOrderedMarker(move.targetMarkerType),
            move.targetMarkerType,
            getMovedTaskState(move.owner.markerType, move.targetMarkerType)
        );
    }

    const previousMovedSibling = findPreviousMovedOrderedSibling(movedOrderedOwners, move);
    const previousExistingOrdinal = getPreviousSiblingOrdinal(
        move.chunk,
        move.owner.lineIndex,
        move.targetDepth,
        move.targetMarkerType,
        move.targetParentLineIndex
    );
    const ordinal = settings.autoRenumberLists
        ? previousMovedSibling?.ordinal ?? ((previousExistingOrdinal ?? 0) + 1)
        : move.owner.ordinal ?? ((previousExistingOrdinal ?? 0) + 1);
    const normalizedOrdinal = previousMovedSibling && settings.autoRenumberLists
        ? previousMovedSibling.ordinal + 1
        : ordinal;

    movedOrderedOwners.push({
        lineIndex: move.owner.lineIndex,
        targetDepth: move.targetDepth,
        targetParentLineIndex: move.targetParentLineIndex,
        markerType: move.targetMarkerType,
        ordinal: normalizedOrdinal
    });

    return formatMarkerPrefix(
        formatOrderedListMarker(move.targetMarkerType.style, normalizedOrdinal),
        move.targetMarkerType,
        getMovedTaskState(move.owner.markerType, move.targetMarkerType)
    );
}

function findPreviousMovedOrderedSibling(
    movedOrderedOwners: MovedOrderedOwner[],
    move: OwnerMove
): MovedOrderedOwner | null {
    for (let index = movedOrderedOwners.length - 1; index >= 0; index--) {
        const moved = movedOrderedOwners[index];
        if (
            moved.targetDepth === move.targetDepth &&
            moved.targetParentLineIndex === move.targetParentLineIndex &&
            moved.markerType.kind === 'ordered' &&
            move.targetMarkerType.kind === 'ordered' &&
            moved.markerType.style === move.targetMarkerType.style
        ) {
            return moved;
        }
    }

    return null;
}

function findMovedParentMove(
    plannedMoves: ReadonlyMap<number, OwnerMove>,
    owner: StandardListNode,
    targetDepth: number
): OwnerMove | null {
    const move = owner.parentLineIndex === null
        ? undefined
        : plannedMoves.get(owner.parentLineIndex);
    return move?.targetDepth === targetDepth - 1 ? move : null;
}

function resolveMovedParentChildMarkerType(
    movedParent: OwnerMove | null,
    owner: StandardListNode,
    settings: PandocExtendedMarkdownSettings
): StandardListMarkerType | null {
    if (
        movedParent &&
        owner.markerType.kind === 'definition' &&
        movedParent.targetMarkerType.kind === 'definition'
    ) {
        return movedParent.targetMarkerType;
    }

    if (
        !movedParent ||
        owner.markerType.kind !== 'unordered' ||
        movedParent.targetMarkerType.kind !== 'unordered'
    ) {
        return null;
    }

    if (!settings.enableUnorderedListMarkerCycling) {
        return owner.markerType;
    }

    return {
        kind: 'unordered',
        marker: resolveFallbackUnorderedMarker(movedParent.targetMarkerType.marker, settings),
        taskState: owner.markerType.taskState
    };
}

/** Keep the selection at the text where it was, and a cursor out of the marker. */
function getMovedSelection(
    view: EditorView,
    nextLines: string[],
    moves: OwnerMove[],
    settings: PandocExtendedMarkdownSettings
): SelectionRange {
    const { main } = view.state.selection;
    const getMovedPosition = (position: number): number => {
        const line = view.state.doc.lineAt(position);
        const lineIndex = line.number - 1;
        const offset = position - line.from;
        const move = moves.find(candidate => candidate.lineIndices.includes(lineIndex));
        const nextOffset = move && lineIndex !== move.owner.lineIndex
            ? Math.max(0, offset + move.targetIndent.length - move.owner.indent.length)
            : getMovedItemOffset(line.text, nextLines[lineIndex], offset, main.empty, settings);
        return getPosition(nextLines, lineIndex, nextOffset);
    };
    return EditorSelection.range(getMovedPosition(main.anchor), getMovedPosition(main.head));
}

function getMovedItemOffset(
    line: string,
    nextLine: string,
    offset: number,
    isCursor: boolean,
    settings: PandocExtendedMarkdownSettings
): number {
    const markerEnd = getMarkerEnd(line, settings);
    const nextMarkerEnd = getMarkerEnd(nextLine, settings);

    if (markerEnd === null || nextMarkerEnd === null) {
        return offset;
    }
    if (offset >= markerEnd) {
        return offset + nextMarkerEnd - markerEnd;
    }
    return isCursor ? nextMarkerEnd : Math.min(offset, nextMarkerEnd);
}

function getMarkerEnd(line: string, settings: PandocExtendedMarkdownSettings): number | null {
    const item = parseStructuralListItem(line, settings);
    return item ? item.indent.length + item.marker.length + item.spaces.length : null;
}

function applyExpectedRenumbering(
    lines: string[],
    moves: OwnerMove[],
    settings: PandocExtendedMarkdownSettings
): void {
    if (!settings.autoRenumberLists) {
        return;
    }

    renumberOrderedGroups(lines, moves.flatMap(({ owner, ...target }) => [
        {
            aroundLineIndex: owner.lineIndex,
            depth: target.targetDepth,
            parentLineIndex: target.targetParentLineIndex,
            markerType: target.targetMarkerType
        },
        {
            aroundLineIndex: owner.lineIndex,
            depth: owner.depth,
            parentLineIndex: owner.parentLineIndex,
            markerType: owner.markerType
        }
    ]), settings);
}
