import { getFencedCodeEnd, isFenceOpening } from '../../shared/blocks/fencedCode';

/**
 * Find a code fence which is never closed. The editor shows everything below it as code, as while
 * typing a code block, although the fence is text for Pandoc.
 * @returns The index of its line, or the number of lines if there is none
 */
export function findOpenCodeFence(lines: string[]): number {
    for (let index = 0; index < lines.length; index++) {
        if (isFenceOpening(lines[index])) {
            const end = getFencedCodeEnd(lines, index);
            if (end === null) {
                return index;
            }
            index = end;
        }
    }
    return lines.length;
}
