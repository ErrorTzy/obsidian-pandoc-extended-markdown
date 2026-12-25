/**
 * Finds the citations which the Lua filter for fenced divs replaces with a reference, such
 * as `@thm` and `[@thm]`. As in Pandoc, others are only recognized to leave them alone.
 */
import { BracketReader } from '../tables/bracketReader';
import { getWikilinkEnd, readInlineChunk } from '../tables/inlineChunks';
import { parseTableAttributes } from '../tables/tableAttributes';

export interface Citation {
    start: number;
    end: number;
    key: string;
}

/** Punctuation only belongs to a key if there is more of the key after it. */
const KEY = /-?@(?:\{([^\s{}]+)\}|((?:[\p{L}\p{N}_*])(?:[\p{L}\p{N}_]|[:.#$%&\-+?<>~/](?=[\p{L}\p{N}_])|[:/](?=\/))*))/uy;
const WORD_END = /[\p{L}\p{N}]$/u;
const ELLIPSIS = '...';
/** At most one line break can precede the brackets which belong to a citation. */
const LOCATOR_SPACING = /[ \t]*(?:\n[ \t]*)?(?=\[(?!\^))/y;

/**
 * Find citations without any text of their own, like that in `[see @thm]` or `@thm [p. 3]`,
 * in one run of inline content.
 */
export function findCitations(text: string, isSource = true): Citation[] {
    return text.includes('@') ? new CitationReader(text, isSource).read() : [];
}

/** Replace the citations in source text for which there is a reference. */
export function replaceCitations(
    source: string,
    getReference: (key: string) => string | undefined
): string {
    let end = 0;
    const parts = findCitations(source).flatMap(citation => {
        const reference = getReference(citation.key);
        if (reference === undefined) {
            return [];
        }
        const text = source.slice(end, citation.start);
        end = citation.end;
        return [text, reference];
    });
    return parts.join('') + source.slice(end);
}

class CitationReader {
    private readonly citations: Citation[] = [];
    private readonly brackets: BracketReader;
    /** The offsets after the destinations of links, by those before them. */
    private readonly linkEnds = new Map<number, number>();
    private keyEnd = -1;

    constructor(
        private readonly text: string,
        /** Whether the text still has code, links, and escapes, and not what they show. */
        private readonly isSource: boolean
    ) {
        this.brackets = new BracketReader(text, isSource);
    }

    read(): Citation[] {
        for (let offset = 0; offset < this.text.length;) {
            offset = this.readInline(offset);
        }
        return this.citations;
    }

    /** Return the offset after the construct at an offset. */
    private readInline(offset: number): number {
        const end = this.getHiddenEnd(offset) ?? this.linkEnds.get(offset);
        if (end !== undefined) {
            return end;
        }
        if (this.text[offset] === '[') {
            return this.readBrackets(offset);
        }
        const citation = this.readKey(offset);
        if (!citation) {
            return offset + 1;
        }
        this.keyEnd = citation.end;
        const locatorEnd = this.getLocatorEnd(citation.end);
        const locator = this.text.slice(citation.end, locatorEnd ?? citation.end);
        if (!/[^[\]\s]/.test(locator)) {
            this.citations.push({ ...citation, end: citation.end + locator.length });
        }
        return citation.end + locator.length;
    }

    /** Skip what only looks like a citation, such as code. */
    private getHiddenEnd(offset: number): number | undefined {
        return this.isSource
            ? readInlineChunk(this.text, offset)?.end ?? getWikilinkEnd(this.text, offset) ?? undefined
            : undefined;
    }

    private readBrackets(offset: number): number {
        const end = this.brackets.getBracketEnd(offset);
        if (end === null || this.text[offset - 1] === '^') {
            return offset + 1;
        }
        const linkEnd = this.brackets.readLinkTarget(end)?.end;
        if (linkEnd !== undefined) {
            this.linkEnds.set(end, linkEnd);
        }
        if (linkEnd !== undefined || this.isReferenceOrSpan(end)) {
            return offset + 1;
        }
        const list = this.readCitationList(offset + 1, end - 1);
        if (!list) {
            return offset + 1;
        }
        if (list.only) {
            this.citations.push({ start: offset, end, key: list.only });
        }
        return end;
    }

    private isReferenceOrSpan(end: number): boolean {
        return (this.text[end] === '[' && this.brackets.getBracketEnd(end) !== null) ||
            (this.text[end] === '{' && parseTableAttributes(this.text, end) !== null);
    }

    /** Read brackets where every part has a key, and tell the key if there is nothing else. */
    private readCitationList(from: number, to: number): { only?: string } | null {
        let citation: Citation | null = null;
        let partCount = 1;
        for (let offset = from; offset < to;) {
            if (this.text[offset] === ';') {
                if (!citation) {
                    return null;
                }
                citation = null;
                partCount++;
            }
            const found: Citation | null = citation ? null : this.readKey(offset);
            citation = found ?? citation;
            offset = found?.end ?? this.getHiddenEnd(offset) ??
                (this.text[offset] === '[' ? this.brackets.getBracketEnd(offset, to) : null) ?? offset + 1;
        }
        if (!citation) {
            return null;
        }
        const affixes = this.text.slice(from, citation.start) + this.text.slice(citation.end, to);
        return partCount === 1 && affixes.trim() === '' ? { only: citation.key } : {};
    }

    private readKey(start: number): Citation | null {
        const { text } = this;
        if ((text[start] !== '@' && !text.startsWith('-@', start)) || !this.canStartAt(start)) {
            return null;
        }
        KEY.lastIndex = start;
        const match = KEY.exec(text);
        return match && { start, end: KEY.lastIndex, key: match[1] ?? match[2] };
    }

    /** An address like `a@b` is text. */
    private canStartAt(start: number): boolean {
        const before = this.text.slice(Math.max(0, start - ELLIPSIS.length), start);
        return start === this.keyEnd || !(
            WORD_END.test(before) ||
            (before.endsWith('.') && before !== ELLIPSIS) ||
            (before.endsWith('-') && this.text[start] === '-')
        );
    }

    /** Return the offset after brackets such as ` [p. 3]`, which are a part of the citation. */
    private getLocatorEnd(keyEnd: number): number | null {
        LOCATOR_SPACING.lastIndex = keyEnd;
        if (!LOCATOR_SPACING.test(this.text)) {
            return null;
        }
        const start = LOCATOR_SPACING.lastIndex;
        const end = this.brackets.getBracketEnd(start);
        return '([{'.includes(this.text[end ?? start] ?? ' ') ? null : end;
    }
}
