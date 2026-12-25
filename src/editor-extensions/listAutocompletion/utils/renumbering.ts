import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';
import { getSiblings, ListChunk, parseListChunk, SiblingGroup } from './listChunk';
import { formatMarker } from './markerType';
import { findVerbatimLines } from './verbatimLines';

/** A group of siblings, by a line in the chunk which has them. */
export interface LocatedGroup extends SiblingGroup {
    aroundLineIndex: number;
}

/** Renumber groups one after the other, and parse their chunk again only if a marker changed. */
export function renumberSiblings(
    lines: string[],
    groups: readonly LocatedGroup[],
    settings: PandocExtendedMarkdownSettings
): void {
    // Other numbers do not change which lines are code.
    const verbatimLines = findVerbatimLines(lines, settings);
    let chunk: ListChunk | undefined;
    const finishedGroups = new Set<string>();

    for (const group of groups) {
        const { aroundLineIndex, depth, parentLineIndex, markerType } = group;
        if (markerType.kind !== 'ordered') {
            continue;
        }
        if (!chunk || aroundLineIndex < chunk.startIndex || aroundLineIndex > chunk.endIndex) {
            chunk = parseListChunk(lines, aroundLineIndex, settings, verbatimLines);
            finishedGroups.clear();
        }

        const key = `${depth} ${parentLineIndex} ${markerType.style}`;
        if (!finishedGroups.has(key) && renumberGroup(lines, chunk, group)) {
            chunk = undefined;
        } else {
            finishedGroups.add(key);
        }
    }
}

/** Continue the number of the first sibling, and return whether a line changed. */
function renumberGroup(lines: string[], chunk: ListChunk, group: SiblingGroup): boolean {
    const siblings = getSiblings(chunk, group);
    const firstOrdinal = siblings[0]?.ordinal ?? 1;
    let hasChanged = false;

    siblings.forEach(({ lineIndex, indent, markerType, content }, index) => {
        const line = `${indent}${formatMarker(markerType, firstOrdinal + index)}${content}`;
        hasChanged ||= line !== lines[lineIndex];
        lines[lineIndex] = line;
    });
    return hasChanged;
}
