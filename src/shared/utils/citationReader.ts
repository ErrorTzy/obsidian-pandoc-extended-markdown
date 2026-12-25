/**
 * Reads the citations in one run of inline content like Pandoc, along with what is shown instead
 * of them if they refer to fenced divs.
 */
import { EXAMPLE_LABEL } from '../patterns';
import { BracketReader, MAX_BRACKET_DEPTH } from '../tables/bracketReader';
import { getWikilinkEnd, readInlineChunk } from '../tables/inlineChunks';
import { parseTableAttributes } from '../tables/tableAttributes';
import { isEscaped } from './smartDash';
import { TextSearch } from './textSearch';

/** Whether a div has the key as its id. Citations with any other key are left alone. */
export type IsKnownKey = (key: string) => boolean;

/** Text in which the renderer has replaced the markup which it knows. */
export interface RenderedText {
    /** Get what is directly around the character at an offset, such as an element for emphasis. */
    getParent(offset: number): unknown;
    /** Whether emphasis ends directly before an offset. */
    isAfterEmphasis(offset: number): boolean;
}

/** Text of a citation which is not shown as it is. */
export interface CitationPart {
    start: number;
    end: number;
    /** The key whose reference is shown, or else the text. */
    key?: string;
    text: string;
    /** The part is only replaced if all of these are known. */
    keys: readonly string[];
}

export interface Citation {
    start: number;
    end: number;
    /** These include the parts of the citations which are in the text of this one. */
    parts: CitationPart[];
}

export interface ExampleReference {
    start: number;
    end: number;
    label: string;
    /** Whether it includes the parentheses around the label. */
    hasParentheses: boolean;
}

interface CitationKey {
    start: number;
    end: number;
    key: string;
}

/** What semicolons separate in brackets, without the space around it. */
interface BracketPart {
    start: number;
    end: number;
    key: CitationKey | null;
}

/** The brackets after a key, as in `@thm [p. 3; @lem]`. */
interface Locator {
    start: number;
    end: number;
    parts: BracketPart[];
}

/** Punctuation only belongs to a key if there is more of the key after it. */
const KEY = /-?@(?:\{([^\s{}]+)\}|((?:[\p{L}\p{N}_*])(?:[\p{L}\p{N}_]|[:.#$%&\-+?<>~/](?=[\p{L}\p{N}_])|[:/](?=\/))*))/uy;
const LABEL = new RegExp(`@(${EXAMPLE_LABEL})`, 'uy');
const LABEL_ONLY = new RegExp(`^${EXAMPLE_LABEL}$`, 'u');
const WORD_END = /[\p{L}\p{N}]$/u;
const ELLIPSIS = '...';
/** At most one line break can precede the brackets which belong to a citation. */
const LOCATOR_SPACING = /[ \t]*(?:\n[ \t]*)?(?=\[(?!\^))/y;
/** Without one of these marks, there is a comma before the text of a locator. */
const JOINED_MARK = /[,;:.!?，；：。、！？（]/;
const SEPARATOR = /^;\s+$/;
const ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);/iy;
/** A reference to a footnote, whether or not there is one. */
const NOTE_REFERENCE = /\[\^[^\s\]]+\]/y;
const NESTED_START = /(?:\*{1,3}(?!\*)|_{1,3}(?!_)|~~|["'])(?!\s)/y;
/** The ends of emphasis and quotes, some with the last character of the content. */
const NESTED_ENDS: Record<string, RegExp> = {
    '*': /[^\s*]\*(?!\*)/g,
    '**': /[^\s*]\*\*/g,
    '***': /[^\s*]\*\*\*/g,
    '_': /[^\s_]_(?![\p{L}\p{N}_])/gu,
    '__': /[^\s_]__(?![\p{L}\p{N}])/gu,
    '___': /[^\s_]___(?![\p{L}\p{N}])/gu,
    '~~': /[^\s~]~~/g,
    '"': /"/g,
    '\'': /\S'(?![\p{L}\p{N}])/gu
};

export class CitationReader {
    /** The citations whose keys are all known. */
    readonly citations: Citation[] = [];
    readonly references: ExampleReference[] = [];
    private readonly brackets: BracketReader;
    private readonly search: TextSearch;
    /** Whether the text still has code, links, and escapes, and not what they show. */
    private readonly isSource: boolean;
    /** The offsets after what was read before, such as the destinations of links, by its start. */
    private readonly readEnds = new Map<number, number>();
    /** The replaced citations around the current offset, which are in the text of each other. */
    private readonly around: { end: number; keys: readonly string[] }[] = [];
    private readonly emphasisEnds = new Set<number>();
    private keyEnd = -1;

    constructor(
        private readonly text: string,
        private readonly isKnown: IsKnownKey,
        private readonly rendered?: RenderedText
    ) {
        this.isSource = !rendered;
        this.brackets = new BracketReader(text, this.isSource);
        this.search = new TextSearch(text);
    }

    read(): this {
        for (let offset = 0; offset < this.text.length;) {
            offset = this.readInline(offset);
        }
        this.citations.forEach(({ parts }) => parts.sort((a, b) => a.start - b.start));
        return this;
    }

    /** Return the offset after the construct at an offset. */
    private readInline(offset: number): number {
        const readEnd = this.readEnds.get(offset);
        if (readEnd !== undefined) {
            this.keyEnd = readEnd;
            return readEnd;
        }
        const end = this.getHiddenEnd(offset);
        if (end !== null) {
            return end;
        }
        if (this.text[offset] === '[') {
            return this.readBrackets(offset);
        }
        const mark = this.getNestedMark(offset);
        if (mark) {
            this.readNested(offset, this.text.length);
            return offset + mark.length;
        }
        const key = this.readKey(offset);
        return key ? this.readTextCitation(key) : this.readExampleLabel(offset) ?? offset + 1;
    }

    /** Skip what only looks like a citation, such as code. */
    private getHiddenEnd(offset: number): number | null {
        return this.isSource
            ? readInlineChunk(this.text, offset)?.end ?? getWikilinkEnd(this.text, offset)
            : null;
    }

    /** Read a citation which starts with its key, as in `@thm [p. 3]`. */
    private readTextCitation(key: CitationKey): number {
        this.keyEnd = key.end;
        if (LABEL_ONLY.test(key.key)) {
            this.readExampleLabel(key.end - key.key.length - 1);
        }
        const locator = this.readLocator(key);
        const end = locator?.end ?? key.end;
        if (!this.addCitation(key.start, end, [{ ...key, key }, ...locator?.parts ?? []])) {
            return end;
        }
        if (locator) {
            this.readEnds.set(locator.start, locator.start + 1);
        }
        return key.end;
    }

    /** Read a list of citations, as in `[see @thm; @lem, p. 3]`. */
    private readBrackets(offset: number): number {
        NOTE_REFERENCE.lastIndex = offset;
        if (NOTE_REFERENCE.test(this.text)) {
            return NOTE_REFERENCE.lastIndex;
        }
        const end = this.brackets.getBracketEnd(offset);
        if (end === null || this.text[offset - 1] === '^') {
            return offset + 1;
        }
        const linkEnd = this.brackets.readLinkTarget(end)?.end;
        if (linkEnd !== undefined) {
            this.readEnds.set(end, linkEnd);
        }
        const isCitable = linkEnd === undefined && !this.isReferenceOrSpan(end);
        const parts = isCitable ? this.readParts(offset, end) : null;
        if (!parts?.every(({ key }) => key)) {
            return offset + 1;
        }
        return this.addCitation(offset, end, parts) ? offset + 1 : end;
    }

    /** Read brackets such as ` [p. 3]` after a key, which are a part of the citation. */
    private readLocator(key: CitationKey): Locator | null {
        LOCATOR_SPACING.lastIndex = key.end;
        if (!LOCATOR_SPACING.test(this.text)) {
            return null;
        }
        const start = LOCATOR_SPACING.lastIndex;
        const end = this.brackets.getBracketEnd(start);
        if (end === null || this.getParent(start) !== this.getParent(key.start) ||
            this.brackets.readLinkTarget(end) || this.isReferenceOrSpan(end)) {
            return null;
        }
        const [text, ...others] = this.readParts(start, end) ?? [];
        const isLocator = text && (text.key || !'([{'.includes(this.text[end] ?? ' '));
        return isLocator && others.every(part => part.key)
            ? { start, end, parts: text.end > text.start ? [text, ...others] : others }
            : null;
    }

    private isReferenceOrSpan(end: number): boolean {
        return (this.text[end] === '[' && this.brackets.getBracketEnd(end) !== null) ||
            (this.text[end] === '{' && parseTableAttributes(this.text, end) !== null);
    }

    /**
     * Read what is in brackets, along with the first key of each part. Unclosed emphasis
     * makes them text.
     */
    private readParts(open: number, end: number): BracketPart[] | null {
        const { text } = this;
        const parts: BracketPart[] = [];
        const parent = this.getParent(open);
        let start = open + 1;
        let key: CitationKey | null = null;
        for (let offset: number | null = start; offset < end;) {
            const isInside: boolean = this.getParent(offset) !== parent;
            if (offset === end - 1 || (text[offset] === ';' && !isInside)) {
                parts.push({ ...this.trim(start, offset), key });
                key = null;
                start = ++offset;
                continue;
            }
            const found: CitationKey | null = key || isInside ? null : this.readKey(offset);
            key = found ?? key;
            offset = found?.end ?? this.getHiddenEnd(offset) ??
                (text[offset] === '[' ? this.brackets.getBracketEnd(offset, end - 1) : null) ??
                this.readNested(offset, end - 1);
            // A key in braces can include the closing bracket.
            if (offset === null || offset >= end) {
                return null;
            }
        }
        return parts;
    }

    private getParent(offset: number): unknown {
        return this.rendered?.getParent(offset);
    }

    private trim(start: number, end: number): { start: number; end: number } {
        const content = this.text.slice(start, end);
        const trimmed = content.trimStart();
        const contentStart = end - trimmed.length;
        return { start: contentStart, end: contentStart + trimmed.trimEnd().length };
    }

    /**
     * Read emphasis, quotes, or an entity, which can have semicolons and keys.
     * @returns The offset after it, or null if it is unclosed emphasis
     */
    private readNested(offset: number, to: number): number | null {
        const { text } = this;
        if (text[offset] === '&') {
            ENTITY.lastIndex = offset;
            return this.isSource && ENTITY.test(text) ? ENTITY.lastIndex : offset + 1;
        }
        const mark = this.getNestedMark(offset);
        if (!mark) {
            return offset + 1;
        }
        const isEmphasis = /[*_]/.test(mark);
        const end = this.search.find(NESTED_ENDS[mark], offset + mark.length)?.end;
        if (end === undefined || end > to) {
            return isEmphasis ? null : offset + mark.length;
        }
        if (isEmphasis) {
            this.emphasisEnds.add(end);
        }
        return end;
    }

    /** Get what can start emphasis or quotes at an offset. */
    private getNestedMark(offset: number): string | undefined {
        NESTED_START.lastIndex = offset;
        const mark = NESTED_START.exec(this.text)?.[0];
        const isInWord = mark && !/[*~]/.test(mark) &&
            WORD_END.test(this.text.slice(Math.max(0, offset - 2), offset));
        return isInWord ? undefined : mark;
    }

    /**
     * Add a citation, unless it has another key than those of divs.
     * @param shown The keys and the text around them, which is all that is shown
     */
    private addCitation(start: number, end: number, shown: readonly BracketPart[]): boolean {
        const keys = shown.flatMap(({ key }) => key ? [key] : []);
        while (this.around.length > 0 && this.around[this.around.length - 1].end <= start) {
            this.around.pop();
        }
        if (this.around.length === MAX_BRACKET_DEPTH || !keys.every(({ key }) => this.isKnown(key))) {
            return false;
        }
        const outer = this.around[this.around.length - 1];
        const needed = Array.from(new Set([...outer?.keys ?? [], ...keys.map(({ key }) => key)]));
        this.around.push({ end, keys: needed });
        keys.forEach(key => this.readEnds.set(key.start, key.end));

        const parts = this.getReplacedParts(start, end, shown).map(part => ({ ...part, keys: needed }));
        if (outer) {
            const outermost = this.citations[this.citations.length - 1];
            parts.forEach(part => outermost.parts.push(part));
        } else {
            this.citations.push({ start, end, parts });
        }
        return true;
    }

    private getReplacedParts(
        start: number,
        end: number,
        shown: readonly BracketPart[]
    ): Omit<CitationPart, 'keys'>[] {
        const parts: Omit<CitationPart, 'keys'>[] = [];
        const replace = (from: number, to: number, text: string): void => {
            const source = this.text.slice(from, to);
            if (source !== text && !(text === '; ' && SEPARATOR.test(source))) {
                parts.push({ start: from, end: to, text });
            }
        };
        let offset = start;
        shown.forEach(({ start: from, end: to, key }, index) => {
            const mark = key ? '; ' : JOINED_MARK.test(this.text[from]) ? '' : ', ';
            replace(offset, from, index === 0 ? '' : mark);
            if (key) {
                parts.push({ start: key.start, end: key.end, key: key.key, text: '' });
            }
            offset = to;
        });
        replace(offset, end, '');
        return joinRemovedText(parts);
    }

    private readKey(start: number): CitationKey | null {
        const { text } = this;
        if ((text[start] !== '@' && !text.startsWith('-@', start)) || !this.canStartAt(start)) {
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

    /** An address like `a@b` is text, as is a key directly after emphasis. */
    private canStartAt(start: number): boolean {
        if (this.rendered && start > 0 && this.getParent(start - 1) !== this.getParent(start)) {
            return !this.rendered.isAfterEmphasis(start);
        }
        const before = this.text.slice(Math.max(0, start - ELLIPSIS.length), start);
        return start === this.keyEnd || !(
            WORD_END.test(before) ||
            (before.endsWith('.') && before !== ELLIPSIS) ||
            (before.endsWith('-') && this.text[start] === '-') ||
            this.emphasisEnds.has(start)
        );
    }
}

/** Make text which is not shown a part of the key next to it, such as the brackets of `[@thm]`. */
function joinRemovedText(parts: readonly Omit<CitationPart, 'keys'>[]): Omit<CitationPart, 'keys'>[] {
    const joined: Omit<CitationPart, 'keys'>[] = [];
    for (const part of parts) {
        const previous = joined[joined.length - 1];
        const isNext = previous?.end === part.start;
        if (isNext && part.key !== undefined && previous.key === undefined && previous.text === '') {
            joined[joined.length - 1] = { ...part, start: previous.start };
        } else if (isNext && previous.key !== undefined && part.key === undefined && part.text === '') {
            previous.end = part.end;
        } else {
            joined.push(part);
        }
    }
    return joined;
}
