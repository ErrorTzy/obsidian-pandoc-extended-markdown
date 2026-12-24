/**
 * Finds the end of brackets, and of what belongs to them, in one text. An unclosed
 * bracket is only recognized at the end of the text, so that the reader remembers the
 * ends which it has passed. The time to read all brackets then grows with the text only.
 */
import { TextSearch } from '../utils/textSearch';
import { readInlineChunk } from './inlineChunks';
import { parseTableAttributes } from './tableAttributes';

/** Text in deeper brackets is not read, as in corrupted files with thousands of them. */
export const MAX_BRACKET_DEPTH = 100;

export interface LinkTarget {
    target: string;
    end: number;
}

/** Where the destination of a link ends, and where the parenthesis after it does. */
interface TargetEnd {
    targetEnd: number;
    end: number;
}

/** What ends the title of a link, together with the link. */
const TITLE_END: Record<string, RegExp> = {
    '"': /"\s*\)/g,
    '\'': /'\s*\)/g
};
const BRACKETED_TARGET = /^<([^<>\n]*)>/;

export class BracketReader {
    /** The offset after each bracket which was read, or null if it is unclosed. */
    private readonly bracketEnds = new Map<number, number | null>();
    /** The ends of link targets by their start, for each end of the text around them. */
    private readonly targetEnds = new Map<number, Map<number, TargetEnd | null>>();

    private readonly search: TextSearch;

    constructor(
        private readonly text: string,
        /** Whether code, math, and escapes are still written as their source. */
        private readonly isSource = true
    ) {
        this.search = new TextSearch(text);
    }

    /** Return the offset after the brackets which open at an offset. */
    getBracketEnd(from: number, to = this.text.length): number | null {
        if (!this.bracketEnds.has(from)) {
            this.readBrackets(from);
        }
        const end = this.bracketEnds.get(from) ?? null;
        return end !== null && end <= to ? end : null;
    }

    private readBrackets(from: number): void {
        const { text } = this;
        const open: number[] = [];
        for (let offset = from; offset < text.length;) {
            if (text[offset] === '[') {
                open.push(offset);
            } else if (text[offset] === ']') {
                const opening = open.pop();
                if (opening !== undefined) {
                    this.bracketEnds.set(opening, offset + 1);
                }
                if (open.length === 0) {
                    return;
                }
            }
            offset = this.isSource
                ? readInlineChunk(text, offset)?.end ?? offset + 1
                : offset + 1;
        }
        open.forEach(opening => this.bracketEnds.set(opening, null));
    }

    /** Read the `(destination "title")` of an inline link. */
    readLinkTarget(from: number, to = this.text.length): LinkTarget | null {
        if (this.text[from] !== '(') {
            return null;
        }
        const { start, contentStart, bracketed } = this.readTargetStart(from, to);
        let ends = this.targetEnds.get(to);
        if (!ends) {
            ends = new Map();
            this.targetEnds.set(to, ends);
        }
        if (!ends.has(contentStart)) {
            this.readTargets(contentStart, to, ends);
        }
        const found = ends.get(contentStart);
        return found
            ? { target: bracketed ?? this.text.slice(start, found.targetEnd).trim(), end: found.end }
            : null;
    }

    private readTargetStart(
        from: number,
        to: number
    ): { start: number; contentStart: number; bracketed?: string } {
        const start = this.getSpacingEnd(from + 1, to);
        const bracketed = this.text[start] === '<'
            ? this.text.slice(start, to).match(BRACKETED_TARGET)
            : null;
        return {
            start,
            contentStart: start + (bracketed?.[0].length ?? 0),
            bracketed: bracketed?.[1]
        };
    }

    /** Read a link target, and those which start in it. */
    private readTargets(from: number, to: number, ends: Map<number, TargetEnd | null>): void {
        const { text } = this;
        const starts = new Set([from]);
        /** The starts without an end yet, for each open parenthesis. */
        const open: number[][] = [[]];
        let spacingEnd = from;
        for (let offset = from; offset < to; offset++) {
            if (starts.has(offset)) {
                open[open.length - 1].push(offset);
            }
            const character = text[offset];
            if (offset >= spacingEnd && /\s/.test(character)) {
                spacingEnd = this.getSpacingEnd(offset, to);
                const titleEnd = this.getTitleEnd(spacingEnd, to);
                if (titleEnd !== null) {
                    const end = { targetEnd: offset, end: titleEnd };
                    open.flat().forEach(start => ends.set(start, end));
                    return;
                }
            }
            if (character === '\\') {
                offset++;
            } else if (character === '(') {
                starts.add(this.readTargetStart(offset, to).contentStart);
                open.push([]);
            } else if (character === ')') {
                const end = { targetEnd: offset, end: offset + 1 };
                open.pop()?.forEach(start => ends.set(start, end));
                if (open.length === 0) {
                    return;
                }
            }
        }
        open.flat().forEach(start => ends.set(start, null));
    }

    private getSpacingEnd(from: number, to: number): number {
        let end = from;
        while (end < to && /\s/.test(this.text[end])) {
            end++;
        }
        return end;
    }

    /** Return the offset after a quoted title and the parenthesis which closes its link. */
    private getTitleEnd(from: number, to: number): number | null {
        const pattern = from < to ? TITLE_END[this.text[from]] : undefined;
        const end = pattern && this.search.find(pattern, from + 1)?.end;
        return end !== undefined && end <= to ? end : null;
    }

    /** Return the offset after a bracketed span, link, or image with attributes of its own. */
    getAttributedInlineEnd(offset: number): number | null {
        const { text } = this;
        const from = text[offset] === '!' ? offset + 1 : offset;
        const end = text[from] === '[' && text[from + 1] !== '^' ? this.getBracketEnd(from) : null;
        if (end === null) {
            return null;
        }
        return parseTableAttributes(text, this.readLinkTarget(end)?.end ?? end)?.end ?? null;
    }
}
