import { findFirstIndex } from '../../../shared/inline/textSearch';

/**
 * Get the ranges in a run of inline content which are in one of its text nodes, by their
 * positions in this node.
 */
export function getRangesInPiece<T extends { start: number; end: number }>(
    ranges: readonly T[],
    start: number,
    length: number
): T[] {
    return ranges
        .filter(range => range.start >= start && range.end <= start + length)
        .map(range => ({ ...range, start: range.start - start, end: range.end - start }));
}

/** Ranges in the order of their positions, which do not overlap. */
export class OrderedRanges<T extends { start: number; end: number }> {
    private readonly ends: number[];

    constructor(private readonly ranges: readonly T[]) {
        this.ends = ranges.map(({ end }) => end);
    }

    /**
     * Get the parts of ranges which are in a text node, by their positions in this node. Only the
     * first part of a range has `isStart`, as the range can be in more nodes.
     */
    getInPiece(start: number, length: number): (T & { isStart: boolean })[] {
        const parts: (T & { isStart: boolean })[] = [];
        for (let index = findFirstIndex(this.ends, start + 1); index < this.ranges.length; index++) {
            const range = this.ranges[index];
            if (range.start >= start + length) {
                break;
            }
            parts.push({
                ...range,
                start: Math.max(0, range.start - start),
                end: Math.min(length, range.end - start),
                isStart: range.start >= start
            });
        }
        return parts;
    }
}
