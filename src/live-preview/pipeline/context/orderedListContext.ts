// Types
import { ProcessingRange } from '../types';
import type { ResolvedOrderedListItem } from '../../../shared/utils/orderedListMarkers';
import type { DocumentScan } from './documentScan';

/** Resolve the ordered items of all blocks with processed lines, by their one-based line. */
export function resolveOrderedListItemsByLine(
    scan: DocumentScan,
    { lineRanges }: ProcessingRange
): Map<number, ResolvedOrderedListItem> {
    const indexRanges = mergeIndexRanges(lineRanges.map(range => ({
        startIndex: findContainingBlockStart(scan.lines, range.startLine - 1),
        endIndex: findContainingBlockEnd(scan.lines, range.endLine - 1)
    })));
    return new Map(indexRanges
        .flatMap(({ startIndex, endIndex }) => scan.getOrderedItems(startIndex, endIndex))
        .map(item => [item.lineIndex + 1, item]));
}

function mergeIndexRanges(
    ranges: Array<{ startIndex: number; endIndex: number }>
): Array<{ startIndex: number; endIndex: number }> {
    const merged: Array<{ startIndex: number; endIndex: number }> = [];
    for (const range of ranges) {
        const previous = merged[merged.length - 1];
        if (previous && range.startIndex <= previous.endIndex + 1) {
            previous.endIndex = Math.max(previous.endIndex, range.endIndex);
        } else {
            merged.push({ ...range });
        }
    }
    return merged;
}

function findContainingBlockStart(documentLines: string[], startIndex: number): number {
    let index = Math.max(0, Math.min(startIndex, documentLines.length - 1));
    while (index > 0 && documentLines[index - 1].trim() !== '') {
        index--;
    }
    return index;
}

function findContainingBlockEnd(documentLines: string[], endIndex: number): number {
    let index = Math.max(0, Math.min(endIndex, documentLines.length - 1));
    while (index + 1 < documentLines.length && documentLines[index + 1].trim() !== '') {
        index++;
    }
    return index;
}
