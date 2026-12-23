/**
 * Finds text with one of Pandoc's styles, as in `[text]{.smallcaps}`, in one run of
 * inline content. Brackets are read in the order used by Pandoc's reader: a bracketed
 * span takes precedence over emphasis, citations, and links, while code, math,
 * raw HTML, and raw TeX hide the brackets within them.
 */
import type { SpanStyle, TextStyle } from './textStyles';

import { readInlineChunk } from '../tables/inlineChunks';
import { parseTableAttributes } from '../tables/tableAttributes';
import { getSpanStyle, mayContainStyledText, TEXT_STYLES } from './textStyles';

/**
 * Links are only reported if they are within styled text or contain some, and
 * wikilinks, math, and inline notes if they are within styled text. The styles do not
 * apply to a note, which Pandoc moves out of the text.
 */
export type InlineSpanKind = 'styled' | 'link' | 'wikilink' | 'math' | 'note';

/** Only styled text has any styles or attributes. */
export interface InlineSpan extends SpanStyle {
    kind: InlineSpanKind;
    from: number;
    /** The shown text, without the delimiters and the whitespace next to them. */
    contentFrom: number;
    contentTo: number;
    to: number;
    /** Whether the span is part of the text of a link. */
    inLink: boolean;
    /** The destination of a link. */
    target?: string;
}

interface InlineContext {
    inStyledText: boolean;
    inLink: boolean;
}

interface LinkTarget {
    target: string;
    end: number;
}

const AUTOLINK = /^<(?:https?|ftps?|file|mailto|obsidian|doi|tel|data):[^\s<>]*>/i;
/** Elements whose content Pandoc keeps as it is, and processing instructions. */
const VERBATIM_HTML = /^(?:<(pre|script|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<\?[\s\S]*?\?>)/i;
export const WIKILINK = /^\[\[[^[\]|\n]+(\|)?[^[\]\n]*\]\]/;
const CITATION_KEY = /(?:^|[^\p{L}\p{N}\\])@(?:[\p{L}\p{N}_*]|\{[^\s{}]+\})/u;
const LINK_TITLE = /^\s+(?:"[\s\S]*?"|'[\s\S]*?')\s*\)/;

/** Find spans in the order of their start, so that outer spans precede inner ones. */
export function findInlineSpans(text: string, styles: readonly TextStyle[]): InlineSpan[] {
    return mayContainStyledText(text) ? new InlineSpanScanner(text, true, styles).scan() : [];
}

/** Find styled text only, in the same order. */
export function findStyledSpans(text: string, styles: readonly TextStyle[]): InlineSpan[] {
    return findInlineSpans(text, styles).filter(({ kind }) => kind === 'styled');
}

/**
 * Find spans in text which was already rendered, where the only markup left is
 * that which the renderer did not understand.
 */
export function findRenderedStyledSpans(
    text: string,
    styles: readonly TextStyle[]
): InlineSpan[] {
    return mayContainStyledText(text)
        ? new InlineSpanScanner(text, false, styles).scan().filter(({ kind }) => kind === 'styled')
        : [];
}

/** Return the offset after a bracketed span, link, or image with attributes of its own. */
export function getAttributedInlineEnd(text: string, offset: number): number | null {
    return new InlineSpanScanner(text, true, []).getAttributedInlineEnd(offset);
}

/**
 * Remove what is not shown of styled text, so that rendered text compares equal to
 * itself before it was styled, whichever styles are enabled.
 */
export function removeStyleDelimiters(text: string): string {
    const removed = findRenderedStyledSpans(text, TEXT_STYLES)
        .flatMap(({ from, contentFrom, contentTo, to }) => [[from, contentFrom], [contentTo, to]])
        .sort(([left], [right]) => left - right);
    // This can be a whole note, so its text is only copied once.
    const shown = removed.map(([from], index) =>
        text.slice(index > 0 ? removed[index - 1][1] : 0, from));
    return shown.join('') + text.slice(removed[removed.length - 1]?.[1] ?? 0);
}

/** Return the offset after the brackets which open at an offset. */
export function getBracketEnd(text: string, offset: number): number | null {
    return new InlineSpanScanner(text, true, []).getBracketEnd(offset, text.length);
}

/** Return the offset after the `(destination "title")` which starts at an offset. */
export function getLinkTargetEnd(text: string, offset: number): number | null {
    return new InlineSpanScanner(text, true, []).readLinkTarget(offset, text.length)?.end ?? null;
}

class InlineSpanScanner {
    private readonly spans: InlineSpan[] = [];

    constructor(
        private readonly text: string,
        /** Whether code, math, and escapes are still written as their source. */
        private readonly isSource: boolean,
        /** Other styles are ignored. */
        private readonly styles: readonly TextStyle[]
    ) {}

    scan(): InlineSpan[] {
        this.scanRange(0, this.text.length, { inStyledText: false, inLink: false });
        return this.spans;
    }

    getAttributedInlineEnd(offset: number): number | null {
        const { text } = this;
        const from = text[offset] === '!' ? offset + 1 : offset;
        const end = text[from] === '[' && text[from + 1] !== '^'
            ? this.getBracketEnd(from, text.length)
            : null;
        if (end === null) {
            return null;
        }
        const target = this.readLinkTarget(end, text.length);
        return parseTableAttributes(text, target?.end ?? end)?.end ?? null;
    }

    private scanRange(from: number, to: number, context: InlineContext): void {
        for (let offset = from; offset < to;) {
            offset = this.readInline(offset, to, context);
        }
    }

    private readInline(offset: number, to: number, context: InlineContext): number {
        const { text } = this;
        if (text[offset] === '[') {
            return this.readBracket(offset, to, context, false);
        }
        if (text[offset] === '!' && text[offset + 1] === '[') {
            return this.readBracket(offset + 1, to, context, true);
        }
        if (context.inStyledText && text[offset] === '^') {
            this.addNote(offset, to, context);
        }
        const end = this.getOpaqueEnd(offset);
        if (end === null || end > to) {
            return offset + 1;
        }
        if (context.inStyledText && text[offset] === '$') {
            const width = text.startsWith('$$', offset) ? 2 : 1;
            this.addSpan('math', offset, offset + width, end - width, end, context);
        }
        return end;
    }

    /** Pandoc prefers a span or link after a caret, so `^[text]{.ul}` is no note. */
    private addNote(from: number, to: number, context: InlineContext): void {
        const { text } = this;
        const end = this.isSource && text[from + 1] === '['
            ? this.getBracketEnd(from + 1, to)
            : null;
        if (end !== null && !/[[(]/.test(text[end] ?? '') && !parseTableAttributes(text, end)) {
            this.addSpan('note', from, from + 2, end - 1, end, context);
        }
    }

    private readBracket(
        from: number,
        to: number,
        context: InlineContext,
        isImage: boolean
    ): number {
        const { text } = this;
        const end = this.getBracketEnd(from, to);
        // A footnote reference is no span, whether or not the footnote exists.
        if (end === null || text[from + 1] === '^') {
            return from + 1;
        }
        const attributes = isImage ? null : parseTableAttributes(text, end);
        if (attributes && attributes.end <= to) {
            const style = getSpanStyle(attributes.attributes, this.styles);
            if (style) {
                this.addSpan('styled', from, from + 1, end - 1, attributes.end, context, style);
            }
            this.scanRange(from + 1, end - 1, {
                ...context,
                inStyledText: context.inStyledText || style !== null
            });
            return attributes.end;
        }
        return this.readLink(from, end, to, context, isImage);
    }

    /** Read brackets without attributes, which may still belong to other syntax. */
    private readLink(
        from: number,
        end: number,
        to: number,
        context: InlineContext,
        isImage: boolean
    ): number {
        const { text } = this;
        const link = this.readLinkTarget(end, to);
        if (link) {
            const index = this.spans.length;
            if (!context.inLink && !isImage) {
                this.addSpan('link', from, from + 1, end - 1, link.end, context, {
                    target: link.target
                });
            }
            this.scanRange(from + 1, end - 1, { ...context, inLink: true });
            const hasStyledText = this.spans.slice(index).some(({ kind }) => kind === 'styled');
            if (!context.inStyledText && !hasStyledText) {
                this.spans.length = index;
            }
            return this.skipAttributes(link.end, to);
        }

        const wikilink = isImage ? null : text.slice(from, end).match(WIKILINK);
        if (wikilink && context.inStyledText) {
            const label = wikilink[1] ? text.indexOf('|', from) + 1 : from + 2;
            this.addSpan('wikilink', from, label, end - 2, end, context);
        }

        // `[a][b]` is read as a reference, even if there is no definition of `b`.
        const isReference = text[end] === '[' && text[end + 1] !== '^';
        const referenceEnd = isReference ? this.getBracketEnd(end, to) : null;
        if (referenceEnd === null && !isImage && isCitation(text.slice(from + 1, end - 1))) {
            return end;
        }
        this.scanRange(from + 1, end - 1, context);
        if (referenceEnd !== null) {
            this.scanRange(end + 1, referenceEnd - 1, context);
            return this.skipAttributes(referenceEnd, to);
        }
        return isImage ? this.skipAttributes(end, to) : end;
    }

    /** Return the offset after the bracket which closes the one at an offset. */
    getBracketEnd(from: number, to: number): number | null {
        let depth = 0;
        for (let offset = from; offset < to;) {
            const character = this.text[offset];
            if (character === '[') {
                depth++;
            } else if (character === ']' && --depth === 0) {
                return offset + 1;
            }
            offset = this.isSource
                ? readInlineChunk(this.text, offset)?.end ?? offset + 1
                : offset + 1;
        }
        return null;
    }

    private getOpaqueEnd(offset: number): number | null {
        const { text } = this;
        if (!this.isSource) {
            return null;
        }
        if (text[offset] === '<') {
            const remaining = text.slice(offset);
            const verbatim = remaining.match(AUTOLINK) ?? remaining.match(VERBATIM_HTML);
            if (verbatim) {
                return offset + verbatim[0].length;
            }
        }
        return readInlineChunk(text, offset)?.end ?? null;
    }

    private skipAttributes(offset: number, to: number): number {
        const end = parseTableAttributes(this.text, offset)?.end ?? offset;
        return end <= to ? end : offset;
    }

    /** Read the `(destination "title")` of an inline link. */
    readLinkTarget(from: number, to: number): LinkTarget | null {
        const { text } = this;
        if (text[from] !== '(') {
            return null;
        }
        let offset = from + 1;
        while (offset < to && /\s/.test(text[offset])) {
            offset++;
        }
        const bracketed = text.slice(offset, to).match(/^<([^<>\n]*)>/);
        const start = offset;
        let depth = 0;
        for (offset += bracketed?.[0].length ?? 0; offset < to; offset++) {
            const title = text.slice(offset, to).match(LINK_TITLE);
            if (title || (text[offset] === ')' && depth === 0)) {
                return {
                    target: bracketed?.[1] ?? text.slice(start, offset).trim(),
                    end: offset + (title?.[0].length ?? 1)
                };
            }
            if (text[offset] === '\\') {
                offset++;
            } else if (text[offset] === '(') {
                depth++;
            } else if (text[offset] === ')') {
                depth--;
            }
        }
        return null;
    }

    private addSpan(
        kind: InlineSpanKind,
        from: number,
        contentFrom: number,
        contentTo: number,
        to: number,
        { inLink }: InlineContext,
        { styles = [], attributes, target }: Partial<SpanStyle & Pick<InlineSpan, 'target'>> = {}
    ): void {
        this.spans.push({
            kind,
            styles,
            attributes,
            from,
            ...trimContent(this.text, contentFrom, contentTo),
            to,
            inLink,
            target
        });
    }
}

/** Leave out the whitespace at both ends of the content of a span. */
function trimContent(
    text: string,
    from: number,
    to: number
): Pick<InlineSpan, 'contentFrom' | 'contentTo'> {
    const content = text.slice(from, to);
    if (content.trim() === '') {
        return { contentFrom: to, contentTo: to };
    }
    const leading = content.length - content.trimStart().length;
    // An escaped space is a character, so it is not trimmed.
    const trailing = content.match(/(?:^|[^\\\s])(\s+)$/)?.[1].length ?? 0;
    return { contentFrom: from + leading, contentTo: to - trailing };
}

/** Every part of a citation has a key, as in `[see @one; @two, p. 3]`. */
function isCitation(content: string): boolean {
    return content.split(';').every(part => CITATION_KEY.test(part));
}
