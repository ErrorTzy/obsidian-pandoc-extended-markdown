/** Return the offset of each line in the text which the lines make up. For a text, use `getLineOffsets()`. */
export function getLineStarts(lines: readonly string[]): number[] {
    let start = 0;
    return lines.map(line => {
        const current = start;
        start += line.length + 1;
        return current;
    });
}

/** Return the index of the line at an offset, without reading all lines before it. */
export function findLineIndex(lineStarts: readonly number[], offset: number): number {
    let first = 0;
    let last = lineStarts.length - 1;
    while (first < last) {
        const middle = Math.ceil((first + last) / 2);
        if (lineStarts[middle] <= offset) {
            first = middle;
        } else {
            last = middle - 1;
        }
    }
    return first;
}
