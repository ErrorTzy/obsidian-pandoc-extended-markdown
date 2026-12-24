import type { SourceRange } from './tableRegions';
import type { SourceBlock } from './sourceBlocks';

import { CSS_CLASSES } from '../../../core/constants';

import { getRawColumn } from '../../../shared/tables/documentTables';

/** Anything but a blank line, which would make a surrounding list loose. */
const FILLER = '.';
const INDENTATION = /^\s*/;

/**
 * Replace the lines of each block with a `pre` element, which Obsidian accepts next
 * to text and in every container. Other lines keep their numbers, which rendered
 * list items refer to.
 */
export function createPlaceholderSource(
    documentLines: readonly string[],
    { lineStart, lineEnd }: SourceRange,
    blocks: readonly SourceBlock[]
): string {
    const lines = documentLines.slice(lineStart, lineEnd + 1);
    blocks.forEach(({ startLine, endLine, offset }, index) => {
        const firstLine = documentLines[startLine];
        const prefix = firstLine.slice(0, getRawColumn(firstLine, offset));
        // Later lines may leave out quote markers, but a placeholder must not end lazily.
        const continuation = prefix.replace(/[^>\s]/g, ' ');
        for (let line = startLine; line <= endLine; line++) {
            const start = line === startLine
                ? `${prefix}<pre class="${getPlaceholderClass(index)}">`
                : continuation;
            const content = line === startLine ? '' : FILLER;
            lines[line - lineStart] = `${start}${line === endLine ? '</pre>' : content}`;
        }
    });
    return removeCommonIndentation(lines).join('\n');
}

export function findPlaceholder(root: ParentNode, index: number): Element | null {
    return root.querySelector(`pre.${getPlaceholderClass(index)}`);
}

function getPlaceholderClass(index: number): string {
    return `${CSS_CLASSES.TABLE_PLACEHOLDER}-${index}`;
}

/** Content of a list which Obsidian does not know would otherwise be indented code. */
function removeCommonIndentation(lines: string[]): string[] {
    const indentation = Math.min(...lines
        .filter(line => line.trim() !== '')
        .map(line => line.match(INDENTATION)?.[0].length ?? 0));
    return indentation > 0 && Number.isFinite(indentation)
        ? lines.map(line => line.slice(indentation))
        : lines;
}
