/** Locates styled text in a document, or in other text with several blocks. */
import type { PandocBlockContainer, PandocBlockOptions } from '../tables/blockWalker';
import type { InlineSpan, InlineSpanKind } from './inlineSpans';
import type { TextStyle } from './textStyles';

import { walkPandocBlocks } from '../tables/blockWalker';
import { createDocumentLines, getRawColumn } from '../tables/documentTables';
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
export interface DocumentSpan extends DocumentRange {
    kind: InlineSpanKind;
    styles: readonly TextStyle[];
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
    const spans: DocumentSpan[] = [];
    const lineStarts = getLineStarts(documentLines);
    walkPandocBlocks(createDocumentLines(documentLines), options, {
        onInlines: (container, start, end) => {
            const text = container.texts.slice(start, end + 1).join('\n');
            if (mayContainStyledText(text)) {
                const locator = new TextLocator(
                    container, start, end, documentLines, lineStarts);
                spans.push(...findInlineSpans(text, styles).map(span => locator.locate(span)));
            }
        }
    });
    return spans.sort((left, right) => left.from - right.from || right.to - left.to);
}

/** Converts offsets in the joined text of a block to offsets in the document. */
class TextLocator {
    /** Lines of the block, with the offset of each line in the joined text. */
    private readonly lines: Array<{
        start: number;
        text: string;
        raw: string;
        rawStart: number;
        /** Columns of container markup before the text. */
        columns: number;
    }> = [];

    constructor(
        { lines, texts }: PandocBlockContainer,
        first: number,
        last: number,
        documentLines: readonly string[],
        lineStarts: readonly number[]
    ) {
        let start = 0;
        for (let index = first; index <= last; index++) {
            const { line, offset } = lines[index];
            this.lines.push({
                start,
                text: texts[index],
                raw: documentLines[line],
                rawStart: lineStarts[line],
                columns: offset
            });
            start += texts[index].length + 1;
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
        return this.lines.flatMap(line => {
            const indentation = line.text.length - line.text.trimStart().length;
            const start = Math.max(from - line.start, indentation);
            const end = Math.min(to - line.start, line.text.length);
            return start < end
                ? [{
                    from: line.rawStart + getRawColumn(line.raw, line.columns + start),
                    to: line.rawStart + getRawColumn(line.raw, line.columns + end)
                }]
                : [];
        });
    }
}

function getLineStarts(lines: readonly string[]): number[] {
    let start = 0;
    return lines.map(line => {
        const current = start;
        start += line.length + 1;
        return current;
    });
}
