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
