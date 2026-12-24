import type {
    PandocTableAttributes,
    PandocTableCaption,
    PandocTableParseContext
} from './types';

import { LineSearch } from '../utils/lineSearch';
import { getFenceOpening, isHtmlBlockBoundary } from '../utils/pandocBlockBoundaries';
import { BracketReader } from './bracketReader';
import { readInlineChunk } from './inlineChunks';
import { isBlankLine, isFencedDivEnd, isListStart } from './sourceLines';
import { findEndOutsideChunks } from './spanningChunks';
import { createEmptyTableAttributes, parseTableAttributes } from './tableAttributes';

const CAPTION_START = /^ {0,3}(?::(?!\p{P})|[Tt]able:)/u;

/** Parse a `Table:`/`:` caption paragraph, including any trailing table attributes. */
export function parseTableCaption(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext
): PandocTableCaption | null {
    if (!context.options.tableCaptions) {
        return null;
    }
    const prefix = lines[startLine]?.match(CAPTION_START)?.[0];
    if (prefix === undefined) {
        return null;
    }

    const paragraphEnd = getParagraphEndLine(lines, startLine, context);
    const text = lines.slice(startLine, paragraphEnd + 1).join('\n');
    const trailing = context.options.tableAttributes
        ? findTrailingAttributes(text, prefix.length)
        : null;
    if (!trailing && paragraphEnd === lines.length - 1 && !context.endsWithBlankLine) {
        return null;
    }
    const sourceEnd = trailing?.start ?? text.length;
    const source = text.slice(prefix.length, sourceEnd);
    // Block-level HTML is not inline content, so it invalidates the caption.
    if (source.split('\n').slice(1).some(isHtmlBlockBoundary)) {
        return null;
    }
    const leadingSpace = source.match(/^[ ]*/)?.[0].length ?? 0;

    return {
        source: source.trim(),
        attributes: trailing?.attributes ?? createEmptyTableAttributes(),
        position: { line: startLine, column: prefix.length + leadingSpace },
        startLine,
        endLine: trailing
            ? startLine + text.slice(0, trailing.end).split('\n').length - 1
            : paragraphEnd
    };
}

/** Find the last line reached by an inline sequence starting on `startLine`. */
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
            (_, line) => endsParagraph(lines, line, context)
        );
        return next < 0 ? lines.length : next;
    };
    // In lists, Pandoc also ends inline code at a list marker, but no other construct.
    return findEndOutsideChunks(lines, startLine, findEnd, (kind, line) =>
        kind !== 'code' || !inList || !isListStart(lines[line])) - 1;
}

function endsParagraph(
    lines: string[],
    index: number,
    context: PandocTableParseContext
): boolean {
    const line = lines[index];
    return isBlankLine(line) ||
        (context.inFencedDiv && isFencedDivEnd(line)) ||
        (context.listsInterruptParagraphs && isListStart(line)) ||
        (line.startsWith('```') && getFenceOpening(lines, index, line) !== null);
}

/** Attributes end the caption at the first line on which nothing follows them. */
function findTrailingAttributes(
    text: string,
    startOffset: number
): { attributes: PandocTableAttributes; start: number; end: number } | null {
    const brackets = new BracketReader(text);
    let offset = startOffset;
    while (offset < text.length) {
        if (text[offset] === '{') {
            const parsed = parseTableAttributes(text, offset);
            if (parsed && /^ *(?:\n|$)/.test(text.slice(parsed.end))) {
                return { attributes: parsed.attributes, start: offset, end: parsed.end };
            }
        }
        offset = brackets.getAttributedInlineEnd(offset) ??
            getInlineChunkEnd(text, offset) ?? offset + 1;
    }
    return null;
}

/** Attributes right after a code span belong to the code. */
function getInlineChunkEnd(text: string, offset: number): number | null {
    const chunk = readInlineChunk(text, offset);
    return chunk?.kind === 'code'
        ? parseTableAttributes(text, chunk.end)?.end ?? chunk.end
        : chunk?.end ?? null;
}
