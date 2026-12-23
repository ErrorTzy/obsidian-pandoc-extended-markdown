import type { PandocTableCaption } from '../types';

import { getTextWidth } from '../textWidth';

/** Width at which a caption wraps. A caption on one line stays on one line. */
export function getCaptionWidth(
    lines: readonly string[],
    { startLine, position, source }: PandocTableCaption
): number {
    const sourceLines = source.split('\n').length;
    return sourceLines === 1
        ? Infinity
        : Math.max(...lines.slice(startLine, startLine + sourceLines).map(getTextWidth)) -
            position.column;
}

/** Replace the text of a caption, keeping its marker and attributes. */
export function writeCaption(
    lines: readonly string[],
    { startLine, position, source }: PandocTableCaption,
    text: string[]
): string[] {
    const oldLines = source.split('\n');
    const lastLine = startLine + oldLines.length - 1;
    const lastColumn = oldLines.length === 1 ? position.column : 0;
    const after = lines[lastLine].slice(lastColumn + oldLines[oldLines.length - 1].length);
    const marker = lines[startLine].slice(0, position.column);
    // Pandoc does not read `:` as a marker directly before punctuation.
    const separator = /\s$/.test(marker) ? '' : ' ';
    return [
        ...lines.slice(0, startLine),
        ...`${marker}${separator}${text.join('\n')}${after}`.split('\n'),
        ...lines.slice(lastLine + 1)
    ];
}
