import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';
import { getIndentColumns } from '../../../shared/blocks/indentation';
import { OrderedMarkerReader } from './orderedMarker';
import { getLineIndent, ListItem, parseListItem } from './listItem';
import { getMarkerType, haveSameMarker, MarkerType } from './markerType';

/** An item in the tree of a chunk. */
export interface ListNode extends ListItem {
    lineIndex: number;
    /** 1 for the items which are in no other one. */
    depth: number;
    parentLineIndex: number | null;
    markerType: MarkerType;
    /** The number of an ordered item. */
    ordinal: number | null;
}

/** The lines between two blank ones, with their items in the order of the lines. */
export interface ListChunk {
    startIndex: number;
    endIndex: number;
    nodes: ListNode[];
}

/** The item which a line belongs to. */
export interface ListOwner {
    chunk: ListChunk;
    node: ListNode;
}

/** The siblings of one marker, which are numbered together. */
export interface SiblingGroup {
    depth: number;
    parentLineIndex: number | null;
    markerType: MarkerType;
}

/** The deeper lines right below an item, up to a blank line. */
export interface ChildBlock {
    indent: string;
    /** The marker of the first item in the block, if it has one. */
    markerType: MarkerType | null;
    /** The line of this item, or else the first line. */
    lineIndex: number;
}

/** @param verbatimLines - The lines from `findVerbatimLines()`, which have no items */
export function parseListChunk(
    lines: string[],
    lineIndex: number,
    settings: PandocExtendedMarkdownSettings,
    verbatimLines: ReadonlySet<number>
): ListChunk {
    let startIndex = lineIndex;
    while (startIndex > 0 && lines[startIndex - 1].trim()) {
        startIndex--;
    }
    let endIndex = lineIndex;
    while (endIndex < lines.length - 1 && lines[endIndex + 1].trim()) {
        endIndex++;
    }

    const nodes: ListNode[] = [];
    const ancestors: ListNode[] = [];
    const orderedMarkers = new OrderedMarkerReader(lines);

    for (let index = startIndex; index <= endIndex; index++) {
        const item = verbatimLines.has(index) ? null : parseListItem(lines[index], settings);
        const ordered = item?.kind === 'ordered' ? orderedMarkers.read(index) : null;
        const markerType = item && getMarkerType(item, ordered);
        if (!markerType) {
            continue;
        }

        while (ancestors.length > 0 && ancestors[ancestors.length - 1].indentColumns >= item.indentColumns) {
            ancestors.pop();
        }
        const node: ListNode = {
            ...item,
            lineIndex: index,
            depth: ancestors.length + 1,
            parentLineIndex: ancestors[ancestors.length - 1]?.lineIndex ?? null,
            markerType,
            ordinal: ordered?.ordinal ?? null
        };
        nodes.push(node);
        ancestors.push(node);
    }

    return { startIndex, endIndex, nodes };
}

/** Find the item which starts on a line. */
export function findNodeAtLine({ nodes }: ListChunk, lineIndex: number | null): ListNode | null {
    if (lineIndex === null) {
        return null;
    }
    const node = nodes[countNodesBefore(nodes, lineIndex)];
    return node?.lineIndex === lineIndex ? node : null;
}

/** Find the last item before a line for which a condition holds. */
export function findPreviousNode(
    { nodes }: ListChunk,
    lineIndex: number,
    isMatch: (node: ListNode) => boolean
): ListNode | null {
    for (let index = countNodesBefore(nodes, lineIndex) - 1; index >= 0; index--) {
        if (isMatch(nodes[index])) {
            return nodes[index];
        }
    }
    return null;
}

/** Find the first item after a line for which a condition holds. */
export function findFollowingNode(
    { nodes }: ListChunk,
    lineIndex: number,
    isMatch: (node: ListNode) => boolean
): ListNode | null {
    for (let index = countNodesBefore(nodes, lineIndex + 1); index < nodes.length; index++) {
        if (isMatch(nodes[index])) {
            return nodes[index];
        }
    }
    return null;
}

function countNodesBefore(nodes: readonly ListNode[], lineIndex: number): number {
    let low = 0;
    let high = nodes.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (nodes[middle].lineIndex < lineIndex) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}

/**
 * Find the item which a line belongs to.
 *
 * @param knownChunk - A chunk of the same lines, which is parsed again if the line is not in it
 */
export function findOwner(
    lines: string[],
    lineIndex: number,
    settings: PandocExtendedMarkdownSettings,
    verbatimLines: ReadonlySet<number>,
    knownChunk?: ListChunk
): ListOwner | null {
    if (!lines[lineIndex]?.trim()) {
        return null;
    }

    const chunk = knownChunk && knownChunk.startIndex <= lineIndex && lineIndex <= knownChunk.endIndex
        ? knownChunk
        : parseListChunk(lines, lineIndex, settings, verbatimLines);
    const indentColumns = getLineIndentColumns(lines[lineIndex]);
    let deepestIndentColumns = 0;
    const node = findNodeAtLine(chunk, lineIndex) ?? findPreviousNode(chunk, lineIndex, candidate => {
        // Text after the children of an item does not belong to it.
        const hasChild = deepestIndentColumns > candidate.indentColumns;
        deepestIndentColumns = Math.max(deepestIndentColumns, candidate.indentColumns);
        return candidate.indentColumns < indentColumns && !hasChild;
    });
    return node && { chunk, node };
}

/** Get the lines of text right below an item which belong to it. */
export function getContinuationLines(lines: string[], { chunk, node }: ListOwner): number[] {
    const lineIndices: number[] = [];
    for (let index = node.lineIndex + 1; index <= chunk.endIndex; index++) {
        if (findNodeAtLine(chunk, index) || getLineIndentColumns(lines[index]) <= node.indentColumns) {
            break;
        }
        lineIndices.push(index);
    }
    return lineIndices;
}

export function findChildBlock(lines: string[], owner: ListOwner): ChildBlock | null {
    const continuationLines = getContinuationLines(lines, owner);
    const nextLineIndex = owner.node.lineIndex + 1;
    const child = findNodeAtLine(owner.chunk, nextLineIndex + continuationLines.length);
    if (child?.parentLineIndex === owner.node.lineIndex) {
        return child;
    }
    return continuationLines.length > 0
        ? { indent: getLineIndent(lines[nextLineIndex]), markerType: null, lineIndex: nextLineIndex }
        : null;
}

export function getSiblings({ nodes }: ListChunk, group: SiblingGroup): ListNode[] {
    return nodes.filter(node => isInGroup(node, group));
}

/** Get the number after the last sibling before a line. */
export function getNextOrdinal(chunk: ListChunk, lineIndex: number, group: SiblingGroup): number {
    const sibling = findPreviousNode(chunk, lineIndex, node => isInGroup(node, group));
    return (sibling?.ordinal ?? 0) + 1;
}

function isInGroup(node: ListNode, { depth, parentLineIndex, markerType }: SiblingGroup): boolean {
    return node.depth === depth &&
        node.parentLineIndex === parentLineIndex &&
        haveSameMarker(node.markerType, markerType);
}

function getLineIndentColumns(line: string): number {
    return getIndentColumns(getLineIndent(line));
}
