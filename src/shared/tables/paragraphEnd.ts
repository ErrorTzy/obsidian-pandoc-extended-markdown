import type { PandocTableParseContext } from './types';

import { LineSearch } from '../utils/lineSearch';
import { getFencedCodeEnd } from './fencedCode';
import { isBlankLine, isFencedDivEnd, isListStart } from './sourceLines';
import { findEndOutsideChunks } from './spanningChunks';

/**
 * Get the last line of the paragraph which starts at `startLine`. HTML blocks also end a paragraph,
 * but the reader has to look for them, as a caption with one is no caption.
 */
export function getParagraphEndLine(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext
): number {
    const { inFencedDiv, inList, listsInterruptParagraphs } = context;
    const findEnd = (from: number): number => {
        const next = LineSearch.of(lines).find(
            `paragraph end ${inFencedDiv} ${listsInterruptParagraphs}`,
            from,
            (_, line) => isBlankLine(lines[line]) || interruptsParagraph(lines, line, context)
        );
        return next < 0 ? lines.length : next;
    };
    // In lists, Pandoc also ends inline code at a list marker, but no other construct.
    return findEndOutsideChunks(lines, startLine, findEnd, (kind, line) =>
        kind !== 'code' || !inList || !isListStart(lines[line])) - 1;
}

/** Whether a line starts another block right below a paragraph, and is no lazy line of a quote. */
export function interruptsParagraph(
    lines: string[],
    index: number,
    { inFencedDiv, listsInterruptParagraphs }: PandocTableParseContext
): boolean {
    const line = lines[index];
    return (inFencedDiv && isFencedDivEnd(line)) ||
        (listsInterruptParagraphs && isListStart(line)) ||
        (line.startsWith('```') && getFencedCodeEnd(lines, index) !== null);
}
