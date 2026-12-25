import type {
    PandocTableCaption,
    PandocTableParseContext
} from './types';
import type { ElementAttributes } from '../inline/attributes';

import { isHtmlBlockBoundary } from '../blocks/htmlBlocks';
import { BracketReader } from '../inline/bracketReader';
import { readInlineChunk } from '../inline/inlineChunks';
import { getParagraphEndLine } from '../blocks/paragraphEnd';
import { createEmptyAttributes, parseAttributes } from '../inline/attributes';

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
        attributes: trailing?.attributes ?? createEmptyAttributes(),
        position: { line: startLine, column: prefix.length + leadingSpace },
        startLine,
        endLine: trailing
            ? startLine + text.slice(0, trailing.end).split('\n').length - 1
            : paragraphEnd
    };
}

/** Attributes end the caption at the first line on which nothing follows them. */
function findTrailingAttributes(
    text: string,
    startOffset: number
): { attributes: ElementAttributes; start: number; end: number } | null {
    const brackets = new BracketReader(text);
    let offset = startOffset;
    while (offset < text.length) {
        if (text[offset] === '{') {
            const parsed = parseAttributes(text, offset);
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
        ? parseAttributes(text, chunk.end)?.end ?? chunk.end
        : chunk?.end ?? null;
}
