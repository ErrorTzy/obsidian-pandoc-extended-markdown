/** Locates styled text in a document, or in other text with several blocks. */
import type { PandocBlockContainer, PandocBlockOptions, PandocContainerLine } from '../blocks/blockWalker';
import type { InlineSpan, InlineSpanKind } from './inlineSpans';
import type { SpanStyle, TextStyle } from './textStyles';

import { walkPandocBlocks } from '../blocks/blockWalker';
import { createDocumentLines, createFragmentLines, getRawColumn } from '../document/documentTables';
import { findLineIndex, getLineStarts } from '../inline/lineStarts';
import { findInlineSpans } from './inlineSpans';
import { mayContainStyledText } from './textStyles';

export interface DocumentRange {
    from: number;
    to: number;
}

/**
 * A span at raw document offsets. Its parts have one range per line, which leave
 * out the quote markers and indentation of the containers around the span.
 */
export interface DocumentSpan extends DocumentRange, SpanStyle {
    kind: InlineSpanKind;
    opening: DocumentRange[];
    content: DocumentRange[];
    closing: DocumentRange[];
    inLink: boolean;
    target?: string;
}

/** Find the spans of a document in the order of their start. */
export function findDocumentSpans(
    documentLines: readonly string[],
    options: PandocBlockOptions,
    styles: readonly TextStyle[]
): DocumentSpan[] {
    return findSpans(documentLines, createDocumentLines(documentLines), options, styles);
}

/** Find the spans of a part of a document, such as a cell. */
export function findFragmentSpans(
    texts: readonly string[],
    options: PandocBlockOptions,
    styles: readonly TextStyle[]
): DocumentSpan[] {
    return findSpans(texts, createFragmentLines(texts), options, styles);
}

function findSpans(
    documentLines: readonly string[],
    readLines: PandocContainerLine[],
    options: PandocBlockOptions,
    styles: readonly TextStyle[]
): DocumentSpan[] {
    const spans: DocumentSpan[] = [];
    const lineStarts = getLineStarts(documentLines);
    walkPandocBlocks(readLines, options, {
        onInlines: (container, start, end) => {
            const text = container.texts.slice(start, end + 1).join('\n');
            if (mayContainStyledText(text)) {
                const locator = new TextLocator(
                    container, start, end, documentLines, lineStarts);
                findInlineSpans(text, styles).forEach(span => spans.push(locator.locate(span)));
            }
        }
    });
    return spans.sort((left, right) => left.from - right.from || right.to - left.to);
}

/** Converts offsets in the joined text of a block to offsets in the document. */
class TextLocator {
    private readonly lines: Array<{
        text: string;
        raw: string;
        rawStart: number;
        /** Columns of container markup before the text. */
        columns: number;
    }> = [];
    /** The offset of each line in the joined text. */
    private readonly starts: number[];

    constructor(
        { lines, texts }: PandocBlockContainer,
        first: number,
        last: number,
        documentLines: readonly string[],
        lineStarts: readonly number[]
    ) {
        this.starts = getLineStarts(texts.slice(first, last + 1));
        for (let index = first; index <= last; index++) {
            const { line, offset } = lines[index];
            this.lines.push({
                text: texts[index],
                raw: documentLines[line],
                rawStart: lineStarts[line],
                columns: offset
            });
        }
    }

    locate({ from, contentFrom, contentTo, to, ...span }: InlineSpan): DocumentSpan {
        const opening = this.getRanges(from, contentFrom);
        const closing = this.getRanges(contentTo, to);
        return {
            ...span,
            from: opening[0].from,
            to: closing[closing.length - 1].to,
            opening,
            content: this.getRanges(contentFrom, contentTo),
            closing
        };
    }

    private getRanges(from: number, to: number): DocumentRange[] {
        const ranges: DocumentRange[] = [];
        for (let index = findLineIndex(this.starts, from);
            index < this.lines.length && this.starts[index] < to; index++) {
            const { text, raw, rawStart, columns } = this.lines[index];
            const indentation = text.length - text.trimStart().length;
            const start = Math.max(from - this.starts[index], indentation);
            const end = Math.min(to - this.starts[index], text.length);
            if (start < end) {
                ranges.push({
                    from: rawStart + getRawColumn(raw, columns + start),
                    to: rawStart + getRawColumn(raw, columns + end)
                });
            }
        }
        return ranges;
    }
}
