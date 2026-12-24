/**
 * Finds text with one of Pandoc's styles, as in `[text]{.smallcaps}`, in one run of
 * inline content. Brackets are read in the order used by Pandoc's reader: a bracketed
 * span takes precedence over emphasis, citations, and links, while code, math,
 * raw HTML, and raw TeX hide the brackets within them.
 */
import type { SpanStyle, TextStyle } from './textStyles';

import { BracketReader, MAX_BRACKET_DEPTH } from '../tables/bracketReader';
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
    /** The number of brackets around the text. */
    depth: number;
}

const AUTOLINK = /^<(?:https?|ftps?|file|mailto|obsidian|doi|tel|data):[^\s<>]*>/i;
/** Elements whose content Pandoc keeps as it is, and processing instructions. */
const VERBATIM_HTML = /^(?:<(pre|script|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<\?[\s\S]*?\?>)/i;
export const WIKILINK = /^\[\[[^[\]|\n]+(\|)?[^[\]\n]*\]\]/;
const CITATION_KEY = /(?:^|[^\p{L}\p{N}\\])@(?:[\p{L}\p{N}_*]|\{[^\s{}]+\})/u;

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

class InlineSpanScanner {
    private readonly spans: InlineSpan[] = [];
    private readonly brackets: BracketReader;

    constructor(
        private readonly text: string,
        /** Whether code, math, and escapes are still written as their source. */
        private readonly isSource: boolean,
        /** Other styles are ignored. */
        private readonly styles: readonly TextStyle[]
    ) {
        this.brackets = new BracketReader(text, isSource);
    }

    scan(): InlineSpan[] {
        this.scanRange(0, this.text.length, { inStyledText: false, inLink: false, depth: 0 });
        return this.spans;
    }

    /** Scan the text between two brackets, whose offsets include the brackets. */
    private scanBrackets(from: number, end: number, context: InlineContext): void {
        this.scanRange(from + 1, end - 1, { ...context, depth: context.depth + 1 });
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
            ? this.brackets.getBracketEnd(from + 1, to)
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
        const end = this.brackets.getBracketEnd(from, to);
        // A footnote reference is no span, whether or not the footnote exists.
        if (end === null || text[from + 1] === '^' || context.depth === MAX_BRACKET_DEPTH) {
            return from + 1;
        }
        const attributes = isImage ? null : parseTableAttributes(text, end);
        if (attributes && attributes.end <= to) {
            const style = getSpanStyle(attributes.attributes, this.styles);
            if (style) {
                this.addSpan('styled', from, from + 1, end - 1, attributes.end, context, style);
            }
            this.scanBrackets(from, end, {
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
        const link = this.brackets.readLinkTarget(end, to);
        if (link) {
            const index = this.spans.length;
            if (!context.inLink && !isImage) {
                this.addSpan('link', from, from + 1, end - 1, link.end, context, {
                    target: link.target
                });
            }
            this.scanBrackets(from, end, { ...context, inLink: true });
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
        const referenceEnd = isReference ? this.brackets.getBracketEnd(end, to) : null;
        if (referenceEnd === null && !isImage && isCitation(text.slice(from + 1, end - 1))) {
            return end;
        }
        this.scanBrackets(from, end, context);
        if (referenceEnd !== null) {
            this.scanBrackets(end, referenceEnd, context);
            return this.skipAttributes(referenceEnd, to);
        }
        return isImage ? this.skipAttributes(end, to) : end;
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
