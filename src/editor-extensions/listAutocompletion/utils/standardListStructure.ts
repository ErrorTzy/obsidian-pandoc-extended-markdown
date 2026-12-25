import { INDENTATION } from '../../../core/constants';
import type { PandocExtendedMarkdownSettings } from '../../../core/settings';
import { LIST_MARKERS } from '../../../core/constants/listConstants';
import { ListPatterns } from '../../../shared/patterns';
import { normalizeUnorderedListMarkerOrder } from '../../../shared/types/unorderedListTypes';
import {
    isCustomLabelListsEnabled,
    isSyntaxFeatureEnabled
} from '../../../shared/types/settingsTypes';
import type { OrderedListMarkerStyle } from '../../../shared/types/orderedListTypes';
import {
    getAvailableOrderedMarkerStyles,
    ParsedMarkerCache,
    ParsedOrderedListMarker,
    parseOrderedListMarker
} from '../../../shared/utils/orderedListMarkers';
import {
    parseStandardListItem,
    parseTaskCheckboxPrefix,
    ParsedStandardListItem,
    TaskState
} from '../../../shared/utils/listContext';
import { getPandocOrderedMarkerSpacing } from '../../../shared/utils/pandocListMarkers';

export type StandardListMarkerType =
    | { kind: 'ordered'; style: OrderedListMarkerStyle; taskState: TaskState }
    | { kind: 'unordered'; marker: string; taskState: TaskState }
    | { kind: 'hash'; marker: string; taskState: TaskState }
    | { kind: 'example'; taskState: TaskState }
    | { kind: 'custom-label'; taskState: null }
    | { kind: 'definition'; marker: ':' | '~'; taskState: null };

type StructuralListMarkerKind = ParsedStandardListItem['kind'] |
    'hash' |
    'example' |
    'custom-label' |
    'definition';

export interface ParsedStructuralListItem extends Omit<ParsedStandardListItem, 'kind'> {
    kind: StructuralListMarkerKind;
}

export interface StandardListNode extends ParsedStructuralListItem {
    lineIndex: number;
    lineText: string;
    depth: number;
    parentLineIndex: number | null;
    markerType: StandardListMarkerType;
    /** The number of an ordered item. */
    ordinal: number | null;
}

export interface StandardListChunk {
    startIndex: number;
    endIndex: number;
    nodes: StandardListNode[];
    /** Parsed markers of the lines, which are only valid until the lines change. */
    markers: ParsedMarkerCache;
}

export interface ListOwnerContext {
    chunk: StandardListChunk;
    owner: StandardListNode;
    cursorLineIndex: number;
}

export interface ExplicitChildBlock {
    indent: string;
    /** The marker of the first item in the block, if it has one. */
    markerType: StandardListMarkerType | null;
    /** The line of this item, or else the first line. */
    lineIndex: number;
}

export interface MarkerTypeResolutionOptions {
    explicitMarkerType?: StandardListMarkerType | null;
    fallbackMarkerType?: StandardListMarkerType | null;
}

const NATIVE_ORDERED_MARKER = /^\d+[.)]$/;

interface ListStackEntry {
    indentColumns: number;
    lineIndex: number;
    depth: number;
}

export function getLineIndent(line: string): string {
    return line.match(/^(\s*)/)?.[1] ?? '';
}

export function getIndentColumns(indent: string): number {
    return Array.from(indent).reduce((columns, character) => {
        return columns + (character === INDENTATION.TAB
            ? INDENTATION.TAB_SIZE - columns % INDENTATION.TAB_SIZE
            : 1);
    }, 0);
}

export function getLineIndentColumns(line: string): number {
    return getIndentColumns(getLineIndent(line));
}

export function parseStructuralListItem(
    line: string,
    settings: PandocExtendedMarkdownSettings
): ParsedStructuralListItem | null {
    const standardItem = parseStandardListItem(line);
    if (standardItem) {
        const isFancy = standardItem.kind === 'ordered' && !NATIVE_ORDERED_MARKER.test(standardItem.marker);
        return !isFancy || isSyntaxFeatureEnabled(settings, 'enableFancyLists') ? standardItem : null;
    }

    const hashMatch = isSyntaxFeatureEnabled(settings, 'enableHashAutoNumber')
        ? ListPatterns.isHashList(line) ?? line.match(ListPatterns.EMPTY_HASH_LIST)
        : null;
    if (hashMatch) {
        return parseExtendedListMatch(line, hashMatch, 'hash');
    }

    const exampleMatch = isSyntaxFeatureEnabled(settings, 'enableExampleLists')
        ? ListPatterns.isExampleList(line)
        : null;
    if (exampleMatch) {
        return parseExtendedListMatch(line, exampleMatch, 'example');
    }
    const emptyExampleMatch = isSyntaxFeatureEnabled(settings, 'enableExampleLists')
        ? line.match(ListPatterns.EMPTY_EXAMPLE_LIST)
        : null;
    if (emptyExampleMatch) {
        return {
            kind: 'example',
            indent: emptyExampleMatch[1],
            indentColumns: getIndentColumns(emptyExampleMatch[1]),
            marker: `(@${emptyExampleMatch[2]})`,
            spaces: emptyExampleMatch[3],
            content: '',
            taskState: null
        };
    }

    const customLabelMatch = isCustomLabelListsEnabled(settings)
        ? ListPatterns.isCustomLabelList(line)
        : null;
    if (customLabelMatch) {
        return parseExtendedListMatch(line, customLabelMatch, 'custom-label');
    }
    const emptyCustomLabelWithContentMatch = isCustomLabelListsEnabled(settings)
        ? line.match(/^(\s*)(\{::\})(\s+)(.*)$/)
        : null;
    if (emptyCustomLabelWithContentMatch) {
        return {
            kind: 'custom-label',
            indent: emptyCustomLabelWithContentMatch[1],
            indentColumns: getIndentColumns(emptyCustomLabelWithContentMatch[1]),
            marker: emptyCustomLabelWithContentMatch[2],
            spaces: emptyCustomLabelWithContentMatch[3],
            content: emptyCustomLabelWithContentMatch[4],
            taskState: null
        };
    }
    const emptyCustomLabelMatch = isCustomLabelListsEnabled(settings)
        ? line.match(ListPatterns.EMPTY_CUSTOM_LABEL_LIST)
        : null;
    if (emptyCustomLabelMatch) {
        return {
            kind: 'custom-label',
            indent: emptyCustomLabelMatch[1],
            indentColumns: getIndentColumns(emptyCustomLabelMatch[1]),
            marker: emptyCustomLabelMatch[2],
            spaces: emptyCustomLabelMatch[4],
            content: '',
            taskState: null
        };
    }

    const definitionMatch = isSyntaxFeatureEnabled(settings, 'enableDefinitionLists')
        ? ListPatterns.isDefinitionMarker(line) ?? line.match(ListPatterns.EMPTY_DEFINITION_LIST)
        : null;
    if (definitionMatch) {
        return parseDefinitionListMatch(line, definitionMatch);
    }

    return null;
}

export function formatNonOrderedMarker(markerType: Exclude<StandardListMarkerType, { kind: 'ordered' }>): string {
    switch (markerType.kind) {
        case 'unordered':
        case 'hash':
            return markerType.marker;
        case 'example':
            return LIST_MARKERS.EXAMPLE_FULL;
        case 'custom-label':
            return LIST_MARKERS.CUSTOM_LABEL_FULL;
        case 'definition':
            return markerType.marker;
    }
}

export function formatMarkerPrefix(
    marker: string,
    markerType: StandardListMarkerType,
    taskState: TaskState = markerType.taskState
): string {
    const spacing = markerType.kind === 'ordered'
        ? getPandocOrderedMarkerSpacing(marker)
        : ' ';
    if (taskState === null) {
        return `${marker}${spacing}`;
    }

    return `${marker}${spacing}[${taskState === 'checked' ? 'x' : ' '}] `;
}

export function getInsertedTaskState(markerType: StandardListMarkerType): TaskState {
    return markerType.taskState === null ? null : 'unchecked';
}

export function getMovedTaskState(
    sourceMarkerType: StandardListMarkerType,
    targetMarkerType: StandardListMarkerType
): TaskState {
    if (targetMarkerType.taskState === null) {
        return null;
    }

    return sourceMarkerType.taskState ?? 'unchecked';
}

export function getInsertedMarkerCursorOffset(
    insertedLine: string,
    markerType: StandardListMarkerType
): number {
    if (markerType.taskState !== null) {
        return insertedLine.length;
    }

    if (markerType.kind === 'example') {
        const markerEnd = insertedLine.indexOf(LIST_MARKERS.EXAMPLE_END);
        return markerEnd >= 0 ? markerEnd : insertedLine.length;
    }

    if (markerType.kind === 'custom-label') {
        const markerEnd = insertedLine.indexOf('}');
        return markerEnd >= 0 ? markerEnd : insertedLine.length;
    }

    return insertedLine.length;
}

export function addIndentLevel(indent: string): string {
    return `${indent}${INDENTATION.FOUR_SPACES}`;
}

export function removeIndentLevel(indent: string): string {
    if (indent.endsWith(INDENTATION.FOUR_SPACES)) {
        return indent.slice(0, -INDENTATION.TAB_SIZE);
    }

    if (indent.endsWith(INDENTATION.TAB)) {
        return indent.slice(0, -1);
    }

    return indent.length <= INDENTATION.TAB_SIZE
        ? ''
        : indent.slice(0, -INDENTATION.TAB_SIZE);
}

export function parseStandardListChunk(
    lines: string[],
    lineIndex: number,
    settings: PandocExtendedMarkdownSettings
): StandardListChunk {
    const startIndex = findChunkStart(lines, lineIndex);
    const endIndex = findChunkEnd(lines, lineIndex);
    const nodes: StandardListNode[] = [];
    const stack: ListStackEntry[] = [];
    // A marker can depend on all markers before it, so each one is only parsed once.
    const markers: ParsedMarkerCache = new Map();

    for (let index = startIndex; index <= endIndex; index++) {
        const item = parseStructuralListItem(lines[index], settings);
        if (!item) {
            continue;
        }

        while (stack.length > 0 && stack[stack.length - 1].indentColumns >= item.indentColumns) {
            stack.pop();
        }

        const parent = stack[stack.length - 1] ?? null;
        const ordered = parseOrderedItemMarker(lines, index, item, markers);
        const markerType = resolveMarkerType(item, ordered);
        if (!markerType) {
            continue;
        }

        const node: StandardListNode = {
            ...item,
            lineIndex: index,
            lineText: lines[index],
            depth: parent ? parent.depth + 1 : 1,
            parentLineIndex: parent?.lineIndex ?? null,
            markerType,
            ordinal: ordered?.ordinal ?? null
        };
        nodes.push(node);
        stack.push({
            indentColumns: item.indentColumns,
            lineIndex: index,
            depth: node.depth
        });
    }

    return { startIndex, endIndex, nodes, markers };
}

/** Find the item which starts on a line. */
export function findNodeAtLine(
    { nodes }: StandardListChunk,
    lineIndex: number | null
): StandardListNode | null {
    if (lineIndex === null) {
        return null;
    }
    const node = nodes[countNodesBefore(nodes, lineIndex)];
    return node?.lineIndex === lineIndex ? node : null;
}

function countNodesBefore(nodes: readonly StandardListNode[], lineIndex: number): number {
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
export function resolveListOwnerAtLine(
    lines: string[],
    lineIndex: number,
    settings: PandocExtendedMarkdownSettings,
    knownChunk?: StandardListChunk
): ListOwnerContext | null {
    if (!lines[lineIndex]?.trim()) {
        return null;
    }

    const chunk = knownChunk && knownChunk.startIndex <= lineIndex && lineIndex <= knownChunk.endIndex
        ? knownChunk
        : parseStandardListChunk(lines, lineIndex, settings);
    const directNode = findNodeAtLine(chunk, lineIndex);
    if (directNode) {
        return {
            chunk,
            owner: directNode,
            cursorLineIndex: lineIndex
        };
    }

    const lineIndentColumns = getLineIndentColumns(lines[lineIndex]);
    let deepestIndentColumns = 0;
    for (let index = countNodesBefore(chunk.nodes, lineIndex) - 1; index >= 0; index--) {
        const candidate = chunk.nodes[index];
        const hasNestedChild = deepestIndentColumns > candidate.indentColumns;
        deepestIndentColumns = Math.max(deepestIndentColumns, candidate.indentColumns);
        if (candidate.indentColumns >= lineIndentColumns || hasNestedChild) {
            continue;
        }

        return {
            chunk,
            owner: candidate,
            cursorLineIndex: lineIndex
        };
    }

    return null;
}

export function getDirectContinuationLineIndices(
    lines: string[],
    owner: StandardListNode,
    settings: PandocExtendedMarkdownSettings
): number[] {
    const lineIndices: number[] = [];

    for (let index = owner.lineIndex + 1; index < lines.length; index++) {
        if (!lines[index].trim()) {
            break;
        }

        const item = parseStructuralListItem(lines[index], settings);
        if (item) {
            break;
        }

        if (getLineIndentColumns(lines[index]) <= owner.indentColumns) {
            break;
        }

        lineIndices.push(index);
    }

    return lineIndices;
}

export function findExplicitChildBlock(
    lines: string[],
    owner: StandardListNode,
    settings: PandocExtendedMarkdownSettings,
    markers: ParsedMarkerCache
): ExplicitChildBlock | null {
    const firstLineIndex = owner.lineIndex + 1;
    if (firstLineIndex >= lines.length || !lines[firstLineIndex].trim()) {
        return null;
    }

    const firstIndent = getLineIndent(lines[firstLineIndex]);
    if (getIndentColumns(firstIndent) <= owner.indentColumns) {
        return null;
    }

    for (let index = firstLineIndex; index < lines.length; index++) {
        if (!lines[index].trim()) {
            break;
        }

        if (getLineIndentColumns(lines[index]) <= owner.indentColumns) {
            break;
        }

        const item = parseStructuralListItem(lines[index], settings);
        if (!item) {
            continue;
        }

        return {
            indent: item.indent,
            markerType: resolveMarkerType(
                item, parseOrderedItemMarker(lines, index, item, markers)),
            lineIndex: index
        };
    }

    return {
        indent: firstIndent,
        markerType: null,
        lineIndex: firstLineIndex
    };
}

export function resolveMarkerTypeForDepth(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number,
    settings: PandocExtendedMarkdownSettings,
    options: MarkerTypeResolutionOptions = {}
): StandardListMarkerType {
    const markerFamily = getMarkerFamily(options.fallbackMarkerType ?? options.explicitMarkerType ?? null);
    const explicitMarkerType = getCompatibleMarkerType(options.explicitMarkerType ?? null, markerFamily);
    if (explicitMarkerType) {
        return explicitMarkerType;
    }

    const previous = findPreviousNodeAtDepth(chunk, editLineIndex, targetDepth, markerFamily);
    if (previous) {
        return previous.markerType;
    }

    const following = findFollowingNodeAtDepth(chunk, editLineIndex, targetDepth, markerFamily);
    if (following) {
        return following.markerType;
    }

    const fallbackMarkerType = getCompatibleMarkerType(options.fallbackMarkerType ?? null, markerFamily);
    if (markerFamily === 'definition') {
        const parent = findDefinitionParentNode(chunk, editLineIndex, targetDepth);
        if (parent?.markerType.kind === 'definition') {
            return parent.markerType;
        }
    }

    return resolveFallbackMarkerType(chunk, targetDepth, settings, fallbackMarkerType);
}

export function findNearestNodeAtDepth(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number
): StandardListNode | null {
    return findPreviousNodeAtDepth(chunk, editLineIndex, targetDepth) ??
        findFollowingNodeAtDepth(chunk, editLineIndex, targetDepth);
}

export function getPreviousSiblingOrdinal(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number,
    markerType: StandardListMarkerType,
    targetParentLineIndex: number | null
): number | null {
    for (let index = chunk.nodes.length - 1; index >= 0; index--) {
        const node = chunk.nodes[index];
        if (node.lineIndex >= editLineIndex) {
            continue;
        }

        if (
            node.depth === targetDepth &&
            node.parentLineIndex === targetParentLineIndex &&
            baseMarkerTypesEqual(node.markerType, markerType)
        ) {
            return node.ordinal;
        }
    }

    return null;
}

export function markerTypesEqual(
    left: StandardListMarkerType,
    right: StandardListMarkerType
): boolean {
    if (left.kind !== right.kind) {
        return false;
    }

    if (left.taskState !== right.taskState) {
        return false;
    }

    return baseMarkerTypesEqual(left, right);
}

export function baseMarkerTypesEqual(
    left: StandardListMarkerType,
    right: StandardListMarkerType
): boolean {
    if (left.kind !== right.kind) {
        return false;
    }

    return left.kind === 'ordered'
        ? left.style === (right as { kind: 'ordered'; style: OrderedListMarkerStyle }).style
        : left.kind === 'unordered' || left.kind === 'hash'
            ? left.marker === (right as { kind: 'unordered' | 'hash'; marker: string }).marker
            : left.kind === right.kind;
}

export function findTargetParentLineIndex(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number
): number | null {
    if (targetDepth <= 1) {
        return null;
    }

    for (let index = chunk.nodes.length - 1; index >= 0; index--) {
        const node = chunk.nodes[index];
        if (node.lineIndex >= editLineIndex) {
            continue;
        }

        if (node.depth === targetDepth - 1) {
            return node.lineIndex;
        }
    }

    return null;
}

function parseOrderedItemMarker(
    lines: string[],
    lineIndex: number,
    item: ParsedStructuralListItem,
    markers: ParsedMarkerCache
): ParsedOrderedListMarker | null {
    return item.kind === 'ordered'
        ? parseOrderedListMarker(lines[lineIndex], lines, lineIndex, markers)
        : null;
}

function resolveMarkerType(
    item: ParsedStructuralListItem,
    ordered: ParsedOrderedListMarker | null
): StandardListMarkerType | null {
    if (item.kind === 'unordered') {
        return { kind: 'unordered', marker: item.marker, taskState: item.taskState };
    }

    if (item.kind === 'hash') {
        return { kind: 'hash', marker: item.marker, taskState: item.taskState };
    }

    if (item.kind === 'example') {
        return { kind: 'example', taskState: item.taskState };
    }

    if (item.kind === 'custom-label') {
        return { kind: 'custom-label', taskState: null };
    }

    if (item.kind === 'definition') {
        return { kind: 'definition', marker: item.marker as ':' | '~', taskState: null };
    }

    return ordered && { kind: 'ordered', style: ordered.style, taskState: item.taskState };
}

function findPreviousNodeAtDepth(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number,
    markerFamily: MarkerFamily | null = null
): StandardListNode | null {
    for (let index = chunk.nodes.length - 1; index >= 0; index--) {
        const node = chunk.nodes[index];
        if (
            node.lineIndex < editLineIndex &&
            node.depth === targetDepth &&
            isMarkerTypeInFamily(node.markerType, markerFamily)
        ) {
            return node;
        }
    }

    return null;
}

function findFollowingNodeAtDepth(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number,
    markerFamily: MarkerFamily | null = null
): StandardListNode | null {
    for (const node of chunk.nodes) {
        if (
            node.lineIndex > editLineIndex &&
            node.depth === targetDepth &&
            isMarkerTypeInFamily(node.markerType, markerFamily)
        ) {
            return node;
        }
    }

    return null;
}

function resolveDefaultOrderedStyle(
    chunk: StandardListChunk,
    targetDepth: number,
    settings: PandocExtendedMarkdownSettings
): OrderedListMarkerStyle {
    const order = getAvailableOrderedMarkerStyles(settings);
    const fallbackOrder = order.length > 0 ? order : ['decimal-period' as OrderedListMarkerStyle];
    const deepestOrdered = [...chunk.nodes]
        .filter(node => node.depth < targetDepth && node.markerType.kind === 'ordered')
        .sort((left, right) => right.depth - left.depth)[0];

    if (deepestOrdered?.markerType.kind === 'ordered') {
        // Markers with two parentheses are not in the order, so those below them follow `a.`.
        const { style } = deepestOrdered.markerType;
        const startIndex = fallbackOrder.indexOf(
            style.replace('two-parens', 'period') as OrderedListMarkerStyle);
        const normalizedStartIndex = startIndex >= 0 ? startIndex : 0;
        return fallbackOrder[
            (normalizedStartIndex + targetDepth - deepestOrdered.depth) % fallbackOrder.length
        ];
    }

    return fallbackOrder[(targetDepth - 1) % fallbackOrder.length];
}

function resolveFallbackMarkerType(
    chunk: StandardListChunk,
    targetDepth: number,
    settings: PandocExtendedMarkdownSettings,
    fallbackMarkerType: StandardListMarkerType | null
): StandardListMarkerType {
    if (fallbackMarkerType?.kind === 'ordered') {
        return {
            kind: 'ordered',
            style: resolveDefaultOrderedStyle(chunk, targetDepth, settings),
            taskState: fallbackMarkerType.taskState
        };
    }

    if (fallbackMarkerType?.kind === 'unordered') {
        return {
            kind: 'unordered',
            marker: resolveFallbackUnorderedMarker(fallbackMarkerType.marker, settings),
            taskState: fallbackMarkerType.taskState
        };
    }

    if (fallbackMarkerType?.kind === 'hash') {
        return { ...fallbackMarkerType };
    }

    if (fallbackMarkerType?.kind === 'example') {
        return { kind: 'example', taskState: fallbackMarkerType.taskState };
    }

    if (fallbackMarkerType?.kind === 'custom-label') {
        return { kind: 'custom-label', taskState: null };
    }

    if (fallbackMarkerType?.kind === 'definition') {
        return {
            kind: 'definition',
            marker: fallbackMarkerType.marker,
            taskState: null
        };
    }

    return {
        kind: 'ordered',
        style: resolveDefaultOrderedStyle(chunk, targetDepth, settings),
        taskState: null
    };
}

export function resolveFallbackUnorderedMarker(
    marker: string,
    settings: PandocExtendedMarkdownSettings
): string {
    if (!settings.enableUnorderedListMarkerCycling) {
        return marker;
    }

    const order = normalizeUnorderedListMarkerOrder(settings.unorderedListMarkerOrder);
    const markerIndex = order.indexOf(marker as '-' | '+' | '*');
    const normalizedMarkerIndex = markerIndex >= 0 ? markerIndex : 0;

    return order[(normalizedMarkerIndex + 1) % order.length];
}

function findChunkStart(lines: string[], lineIndex: number): number {
    for (let index = lineIndex - 1; index >= 0; index--) {
        if (!lines[index].trim()) {
            return index + 1;
        }
    }

    return 0;
}

function findChunkEnd(lines: string[], lineIndex: number): number {
    for (let index = lineIndex + 1; index < lines.length; index++) {
        if (!lines[index].trim()) {
            return index - 1;
        }
    }

    return lines.length - 1;
}

function parseExtendedListMatch(
    line: string,
    match: RegExpMatchArray,
    kind: Exclude<StructuralListMarkerKind, ParsedStandardListItem['kind']>
): ParsedStructuralListItem {
    const indent = match[1];
    const marker = match[2];
    const spaces = match[match.length - 1] ?? '';
    const content = line.slice(match[0].length);
    const taskPrefix = kind === 'hash' || kind === 'example'
        ? parseTaskCheckboxPrefix(spaces, content)
        : null;

    return {
        kind,
        indent,
        indentColumns: getIndentColumns(indent),
        marker,
        spaces: taskPrefix?.spaces ?? spaces,
        content: taskPrefix?.content ?? content,
        taskState: taskPrefix?.taskState ?? null
    };
}

type MarkerFamily = 'definition' | 'normal';

function getMarkerFamily(markerType: StandardListMarkerType | null): MarkerFamily | null {
    if (!markerType) {
        return null;
    }

    return markerType.kind === 'definition' ? 'definition' : 'normal';
}

function getCompatibleMarkerType(
    markerType: StandardListMarkerType | null,
    markerFamily: MarkerFamily | null
): StandardListMarkerType | null {
    return markerType && isMarkerTypeInFamily(markerType, markerFamily) ? markerType : null;
}

function isMarkerTypeInFamily(
    markerType: StandardListMarkerType,
    markerFamily: MarkerFamily | null
): boolean {
    if (!markerFamily) {
        return true;
    }

    return markerFamily === 'definition'
        ? markerType.kind === 'definition'
        : markerType.kind !== 'definition';
}

function findDefinitionParentNode(
    chunk: StandardListChunk,
    editLineIndex: number,
    targetDepth: number
): StandardListNode | null {
    const parentLineIndex = findTargetParentLineIndex(chunk, editLineIndex, targetDepth);

    const parent = findNodeAtLine(chunk, parentLineIndex);
    return parent?.markerType.kind === 'definition' ? parent : null;
}

function parseDefinitionListMatch(
    line: string,
    match: RegExpMatchArray
): ParsedStructuralListItem {
    const indent = match[1];
    const marker = match[2];
    const spaces = match[3] ?? '';
    const content = line.slice(match[0].length);

    return {
        kind: 'definition',
        indent,
        indentColumns: getIndentColumns(indent),
        marker,
        spaces,
        content,
        taskState: null
    };
}
