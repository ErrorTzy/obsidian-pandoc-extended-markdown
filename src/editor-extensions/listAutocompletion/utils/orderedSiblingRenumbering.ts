import type { PandocExtendedMarkdownSettings } from '../../../core/settings';
import { formatOrderedListMarker } from '../../../shared/utils/orderedListMarkers';
import {
    baseMarkerTypesEqual,
    formatMarkerPrefix,
    parseStandardListChunk,
    StandardListChunk,
    StandardListMarkerType
} from './standardListStructure';

export interface OrderedGroupSignature {
    depth: number;
    parentLineIndex: number | null;
    markerType: StandardListMarkerType;
}

/** A group of siblings, by a line in the list which has them. */
export interface OrderedGroup extends OrderedGroupSignature {
    aroundLineIndex: number;
}

export function renumberOrderedGroup(
    lines: string[],
    aroundLineIndex: number,
    signature: OrderedGroupSignature,
    settings: PandocExtendedMarkdownSettings
): void {
    renumberOrderedGroups(lines, [{ ...signature, aroundLineIndex }], settings);
}

/** Renumber groups one after the other, and parse their lists again only if a marker changed. */
export function renumberOrderedGroups(
    lines: string[],
    groups: readonly OrderedGroup[],
    settings: PandocExtendedMarkdownSettings
): void {
    let chunk: StandardListChunk | undefined;
    const finishedGroups = new Set<string>();

    for (const { aroundLineIndex, ...signature } of groups) {
        if (signature.markerType.kind !== 'ordered') {
            continue;
        }
        if (!chunk || aroundLineIndex < chunk.startIndex || aroundLineIndex > chunk.endIndex) {
            chunk = parseStandardListChunk(lines, aroundLineIndex, settings);
            finishedGroups.clear();
        }

        const key = `${signature.depth} ${signature.parentLineIndex} ${signature.markerType.style}`;
        if (!finishedGroups.has(key) && renumberSiblings(lines, chunk, signature)) {
            chunk = undefined;
        } else {
            finishedGroups.add(key);
        }
    }
}

/** Renumber the siblings of one group, and return whether a line changed. */
function renumberSiblings(
    lines: string[],
    chunk: StandardListChunk,
    { depth, parentLineIndex, markerType }: OrderedGroupSignature
): boolean {
    if (markerType.kind !== 'ordered') {
        return false;
    }

    const siblings = chunk.nodes.filter(node =>
        node.depth === depth &&
        node.parentLineIndex === parentLineIndex &&
        baseMarkerTypesEqual(node.markerType, markerType)
    );
    const firstOrdinal = siblings[0]?.ordinal ?? 1;
    let hasChanged = false;

    siblings.forEach((node, index) => {
        const marker = formatOrderedListMarker(markerType.style, firstOrdinal + index);
        const line = `${node.indent}${formatMarkerPrefix(marker, node.markerType)}${node.content}`;
        hasChanged ||= line !== lines[node.lineIndex];
        lines[node.lineIndex] = line;
    });
    return hasChanged;
}
