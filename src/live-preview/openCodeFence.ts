import { findFenceClosing } from '../shared/utils/pandocBlockBoundaries';

const FENCE = /^( {0,3})(`{3,}(?=[^`]*$)|~{3,})/;

/**
 * Find a code fence which is never closed. The editor shows everything below it as code, as while
 * typing a code block, although the fence is text for Pandoc.
 * @returns The index of its line, or the number of lines if there is none
 */
export function findOpenCodeFence(lines: string[]): number {
    for (let index = 0; index < lines.length; index++) {
        const match = lines[index].match(FENCE);
        if (match) {
            const [, indent, marker] = match;
            const fence = {
                character: marker[0] as '`' | '~',
                length: marker.length,
                indentColumns: indent.length
            };
            const closing = findFenceClosing(lines, index, fence);
            if (closing === null) {
                return index;
            }
            index = closing;
        }
    }
    return lines.length;
}
