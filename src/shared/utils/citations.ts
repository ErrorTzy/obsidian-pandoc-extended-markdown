/**
 * Finds what refers to something in the note. References to examples, as in `(@good)`, are those
 * of Pandoc. References to fenced divs, as in `@thm`, are an extension of this plugin: they look
 * like citations, but can be anywhere in the text.
 */
import { EXAMPLE_LABEL } from '../patterns';
import { BracketReader } from '../tables/bracketReader';
import { getWikilinkEnd, readInlineChunk } from '../tables/inlineChunks';
import { parseTableAttributes } from '../tables/tableAttributes';
import { isEscaped } from './smartDash';

export interface Citation {
    start: number;
    end: number;
    key: string;
}

export interface ExampleReference {
    start: number;
    end: number;
    label: string;
    /** Whether it includes the parentheses around the label. */
    hasParentheses: boolean;
}

/** Punctuation only belongs to a key if there is more of the key after it. */
const KEY = /-?@(?:\{([^\s{}]+)\}|((?:[\p{L}\p{N}_*])(?:[\p{L}\p{N}_]|[:.#$%&\-+?<>~/](?=[\p{L}\p{N}_])|[:/](?=\/))*))/uy;
const LABEL = new RegExp(`@(${EXAMPLE_LABEL})`, 'uy');
const LABEL_ONLY = new RegExp(`^${EXAMPLE_LABEL}$`, 'u');
const WORD_END = /[\p{L}\p{N}]$/u;
const ELLIPSIS = '...';
/** At most one line break can precede the brackets which belong to a citation. */
const LOCATOR_SPACING = /[ \t]*(?:\n[ \t]*)?(?=\[(?!\^))/y;

/**
 * Find all keys which can refer to a fenced div in one run of inline content. Brackets with
 * nothing but a key belong to it, as in the Lua filter.
 */
export function findCitations(text: string, isSource = true): Citation[] {
    return text.includes('@') ? new CitationReader(text, isSource).read().citations : [];
}

/**
 * Find what refers to an example if one has the label. Brackets make it a citation, as in
 * `[see (@good)]`, but it can be directly after a word.
 */
export function findExampleReferences(text: string, isSource = true): ExampleReference[] {
    return text.includes('@') ? new CitationReader(text, isSource).read().references : [];
}

/** Replace the citations in source text for which there is a reference. */
export function replaceCitations(
    source: string,
    getReference: (key: string) => string | undefined
): string {
    return replaceRanges(source, findCitations(source), ({ key }) => getReference(key));
}

/** Replace the references in source text whose label has a number. */
export function replaceExampleReferences(
    source: string,
    getNumber: (label: string) => number | undefined
): string {
    return replaceRanges(source, findExampleReferences(source), ({ label, hasParentheses }) => {
        const number = getNumber(label);
        return number === undefined ? undefined : formatExampleNumber(number, hasParentheses);
    });
}

export function formatExampleNumber(number: number, hasParentheses: boolean): string {
    return hasParentheses ? `(${number})` : String(number);
}

function replaceRanges<T extends { start: number; end: number }>(
    source: string,
    ranges: readonly T[],
    getText: (range: T) => string | undefined
): string {
    let end = 0;
    const parts = ranges.flatMap(range => {
        const text = getText(range);
        if (text === undefined) {
            return [];
        }
        const before = source.slice(end, range.start);
        end = range.end;
        return [before, text];
    });
    return parts.join('') + source.slice(end);
}

class CitationReader {
    readonly citations: Citation[] = [];
    readonly references: ExampleReference[] = [];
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

    read(): this {
        for (let offset = 0; offset < this.text.length;) {
            offset = this.readInline(offset);
        }
        return this;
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
            this.addKeyAfterWord(offset);
            return this.readExampleLabel(offset) ?? offset + 1;
        }
        this.keyEnd = citation.end;
        if (LABEL_ONLY.test(citation.key)) {
            this.readExampleLabel(citation.end - citation.key.length - 1);
        }
        const locatorEnd = this.getLocatorEnd(citation.end) ?? citation.end;
        if (/[^[\]\s]/.test(this.text.slice(citation.end, locatorEnd))) {
            this.citations.push(citation);
            this.addKeys(citation.end, locatorEnd);
        } else {
            this.citations.push({ ...citation, end: locatorEnd });
        }
        return locatorEnd;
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
        } else {
            this.addKeys(offset + 1, end - 1);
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

    private addKeys(from: number, to: number): void {
        for (let offset = from; offset < to;) {
            const key = this.readKey(offset);
            if (key) {
                this.citations.push(key);
            }
            offset = key?.end ?? this.addKeyAfterWord(offset) ?? this.getHiddenEnd(offset) ?? offset + 1;
        }
    }

    /** Add a key which is no citation for Pandoc, as in `见@thm`, and return its end. */
    private addKeyAfterWord(at: number): number | undefined {
        const key = this.text[at] === '@' && !(this.isSource && isEscaped(this.text, at))
            ? this.readKeyAt(at)
            : null;
        if (key) {
            this.citations.push(key);
        }
        return key?.end;
    }

    private readKey(start: number): Citation | null {
        return this.canStartAt(start) ? this.readKeyAt(start) : null;
    }

    private readKeyAt(start: number): Citation | null {
        const { text } = this;
        if (text[start] !== '@' && !text.startsWith('-@', start)) {
            return null;
        }
        KEY.lastIndex = start;
        const match = KEY.exec(text);
        return match && { start, end: KEY.lastIndex, key: match[1] ?? match[2] };
    }

    /** Return the offset after a label, which does not need a space before it. */
    private readExampleLabel(at: number): number | null {
        const { text } = this;
        LABEL.lastIndex = at;
        const label = LABEL.exec(text)?.[1];
        if (label === undefined) {
            return null;
        }
        const end = LABEL.lastIndex;
        const hasParentheses = text[at - 1] === '(' && text[end] === ')' &&
            !(this.isSource && isEscaped(text, at - 1));
        this.references.push({
            start: hasParentheses ? at - 1 : at,
            end: hasParentheses ? end + 1 : end,
            label,
            hasParentheses
        });
        return end;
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
