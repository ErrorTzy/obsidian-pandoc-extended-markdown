/**
 * Finds Pandoc's underlined text, `[text]{.underline}`, in one run of inline
 * content. Brackets are read in the order used by Pandoc's reader: a bracketed
 * span takes precedence over emphasis, citations, and links, while code, math,
 * raw HTML, and raw TeX hide the brackets within them.
 */
import { readInlineChunk } from '../tables/inlineChunks';
import { parseTableAttributes } from '../tables/tableAttributes';

/**
 * Links are only reported if they are within underlined text or contain some, and
 * wikilinks and math if they are within underlined text.
 */
export type InlineSpanKind = 'underline' | 'link' | 'wikilink' | 'math';

export interface InlineSpan {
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
    inUnderline: boolean;
    inLink: boolean;
}

interface LinkTarget {
    target: string;
    end: number;
}

const UNDERLINE_CLASSES: ReadonlySet<string> = new Set(['underline', 'ul']);
const UNDERLINE_CLASS_NAME = /\b(?:underline|ul)\b/;
const AUTOLINK = /^<(?:https?|ftps?|file|mailto|obsidian|doi|tel|data):[^\s<>]*>/i;
/** Elements whose content Pandoc keeps as it is, and processing instructions. */
const VERBATIM_HTML = /^(?:<(pre|script|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<\?[\s\S]*?\?>)/i;
const WIKILINK = /^\[\[[^[\]|\n]+(\|)?[^[\]\n]*\]\]/;
const CITATION_KEY = /(?:^|[^\p{L}\p{N}\\])@(?:[\p{L}\p{N}_*]|\{[^\s{}]+\})/u;
const LINK_TITLE = /^\s+(?:"[\s\S]*?"|'[\s\S]*?')\s*\)/;

/** Cheaply rule out text without any underlined span. */
export function mayContainUnderline(text: string): boolean {
    return text.includes(']{') && UNDERLINE_CLASS_NAME.test(text);
}

/** Find spans in the order of their start, so that outer spans precede inner ones. */
export function findInlineSpans(text: string): InlineSpan[] {
    return mayContainUnderline(text) ? new InlineSpanScanner(text, true).scan() : [];
}

/**
 * Find spans in text which was already rendered, where the only markup left is
 * that which the renderer did not understand.
 */
export function findRenderedUnderlines(text: string): InlineSpan[] {
    return mayContainUnderline(text)
        ? new InlineSpanScanner(text, false).scan().filter(({ kind }) => kind === 'underline')
        : [];
}

/** Return the offset after a bracketed span, link, or image with attributes of its own. */
export function getAttributedInlineEnd(text: string, offset: number): number | null {
    return new InlineSpanScanner(text, true).getAttributedInlineEnd(offset);
}

class InlineSpanScanner {
    private readonly spans: InlineSpan[] = [];

    constructor(
        private readonly text: string,
        /** Whether code, math, and escapes are still written as their source. */
        private readonly isSource: boolean
    ) {}

    scan(): InlineSpan[] {
        this.scanRange(0, this.text.length, { inUnderline: false, inLink: false });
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
        const end = this.getOpaqueEnd(offset);
        if (end === null || end > to) {
            return offset + 1;
        }
        if (context.inUnderline && text[offset] === '$') {
            const width = text.startsWith('$$', offset) ? 2 : 1;
            this.addSpan('math', offset, offset + width, end - width, end, context);
        }
        return end;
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
            const isUnderline = attributes.attributes.classes
                .some(name => UNDERLINE_CLASSES.has(name));
            if (isUnderline) {
                this.addSpan('underline', from, from + 1, end - 1, attributes.end, context);
            }
            this.scanRange(from + 1, end - 1, {
                ...context,
                inUnderline: context.inUnderline || isUnderline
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
                this.addSpan('link', from, from + 1, end - 1, link.end, context, link.target);
            }
            this.scanRange(from + 1, end - 1, { ...context, inLink: true });
            const hasUnderline = this.spans.slice(index).some(({ kind }) => kind === 'underline');
            if (!context.inUnderline && !hasUnderline) {
                this.spans.length = index;
            }
            return this.skipAttributes(link.end, to);
        }

        const wikilink = isImage ? null : text.slice(from, end).match(WIKILINK);
        if (wikilink && context.inUnderline) {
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
    private getBracketEnd(from: number, to: number): number | null {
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
    private readLinkTarget(from: number, to: number): LinkTarget | null {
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
        target?: string
    ): void {
        const content = this.text.slice(contentFrom, contentTo);
        const leading = content.length - content.trimStart().length;
        // An escaped space is a character, so it is not trimmed.
        const trailing = content.match(/(?:^|[^\\\s])(\s+)$/)?.[1].length ?? 0;
        const isBlank = content.trim() === '';
        this.spans.push({
            kind,
            from,
            contentFrom: isBlank ? contentTo : contentFrom + leading,
            contentTo: isBlank ? contentTo : contentTo - trailing,
            to,
            inLink,
            target
        });
    }
}

/** Every part of a citation has a key, as in `[see @one; @two, p. 3]`. */
function isCitation(content: string): boolean {
    return content.split(';').every(part => CITATION_KEY.test(part));
}
