/**
 * Inline constructs whose contents hide table, caption, and span delimiters. Each
 * function returns the offset after the construct, or null when none starts here.
 */
import { takesPandocTexOptions } from '../blocks/texCommandNames';
import { getEnvironmentEnd, getEnvironmentEnds } from '../blocks/texEnvironments';
import { findFirstIndex, TextSearch } from './textSearch';

const HTML_TAG = /^(?:<[A-Za-z][\w:-]*(?:\s+[\w:@.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>|<\/[A-Za-z][\w:-]*\s*>)/;
const HTML_COMMENT = '<!--';
/** Elements whose content Pandoc keeps as it is. */
const VERBATIM_TAG = /^<(pre|script|textarea)\b/i;
const VERBATIM_TAG_END: Record<string, RegExp> = {
    pre: /<\/pre\s*>/gi,
    script: /<\/script\s*>/gi,
    textarea: /<\/textarea\s*>/gi
};
const TEX_COMMAND = /^\\(\p{L}+)\*?/u;
/** TeX ignores spaces, and at most one line break, after the name of a command. */
const TEX_COMMAND_SPACING = /^[ \t]*(?:\n[ \t]*)?(?=[[{])/;
const TEX_ENVIRONMENT = '\\begin{';
/** The end of the text also counts as a blank line. */
const BLANK_LINE = /\n[ \t]*(?:\n|$)/g;
const BLANK_LINE_BEFORE_LINE = /\n[ \t]*\n/g;

/** An address, as in `<https://example.com>` and `<name@example.com>`. */
const AUTOLINK = /^<(?:(?:https?|ftps?|file|mailto|obsidian|doi|tel|data):[^\s<>]*|[^\s<>@]+@[^\s<>@]+)>/i;

/** What the constructs of `readInlineChunk` start with. */
export const CHUNK_START = /[`$<\\]/;

export type InlineChunkKind = 'code' | 'math' | 'html' | 'escape' | 'tex';

export interface InlineChunk {
    kind: InlineChunkKind;
    end: number;
}

/** Texts are read one after the other, so only the reader of the latest one is kept. */
let latestReader: InlineChunkReader | null = null;

export function readInlineChunk(text: string, offset: number): InlineChunk | null {
    return CHUNK_START.test(text[offset] ?? '') ? getReader(text).read(offset) : null;
}

/** Get the offset after an element with verbatim content, or a processing instruction. */
export function getVerbatimHtmlEnd(text: string, offset: number): number | null {
    return text[offset] === '<' ? getReader(text).getVerbatimHtmlEnd(offset) : null;
}

/**
 * Get the offset after a wikilink or an embed, as in `[[Note]]` and `![[Note]]`. As in Reading mode,
 * there can be single brackets in it, but neither a line break nor the start of another one.
 */
export function getWikilinkEnd(text: string, offset: number): number | null {
    const start = text[offset] === '!' ? offset + 1 : offset;
    return text.startsWith('[[', start) ? getReader(text).getWikilinkEnd(start + 2) : null;
}

/** Get where the shown text of the wikilink between two offsets starts, which is its alias if it has one. */
export function getWikilinkTextStart(text: string, from: number, end: number): number {
    const nameStart = from + 2;
    const name = text.slice(nameStart, end - 2);
    const separator = name.indexOf('|');
    // Without a name before it, Obsidian shows the separator.
    return name.slice(0, Math.max(separator, 0)).trim() === '' ? nameStart : nameStart + separator + 1;
}

/** Get the offset after an address in angle brackets. */
export function getAutolinkEnd(text: string, offset: number): number | null {
    const autolink = text[offset] === '<' ? text.slice(offset).match(AUTOLINK) : null;
    return autolink && offset + autolink[0].length;
}

function getReader(text: string): InlineChunkReader {
    if (latestReader?.text !== text) {
        latestReader = new InlineChunkReader(text);
    }
    return latestReader;
}

function toChunk(kind: InlineChunkKind, end: number | null): InlineChunk | null {
    return end === null ? null : { kind, end };
}

/** Remembers what it has passed, as a corrupted text can have thousands of unclosed chunks. */
export class InlineChunkReader {
    private readonly search: TextSearch;
    private backticks: BacktickRuns | null = null;
    /** The end of inline math for every offset which was passed on the way to it. */
    private readonly mathEnds = new Map<number, number | null>();
    private readonly argumentEnds = new Map<number, number | null>();
    private environmentEnds: Map<string, number> | null = null;

    constructor(readonly text: string) {
        this.search = new TextSearch(text);
    }

    read(offset: number): InlineChunk | null {
        switch (this.text[offset]) {
            case '`':
                return toChunk('code', this.getCodeSpanEnd(offset));
            case '$':
                return toChunk('math', this.getMathEnd(offset));
            case '<':
                return toChunk('html', this.getHtmlTagEnd(offset));
            case '\\':
                return toChunk('escape', getEscapeEnd(this.text, offset)) ??
                    toChunk('tex', this.getTexCommandEnd(offset));
            default:
                return null;
        }
    }

    getCodeSpanEnd(offset: number): number | null {
        this.backticks ??= new BacktickRuns(this.text);
        const contentStart = this.backticks.getEnd(offset);
        const closing = this.backticks.findStart(contentStart, contentStart - offset);
        const blankLine = this.search.find(BLANK_LINE, contentStart);
        return closing === null || (blankLine && blankLine.start < closing)
            ? null
            : closing + contentStart - offset;
    }

    getWikilinkEnd(nameStart: number): number | null {
        const closing = this.search.find(']]', nameStart + 1);
        const isInterrupted = closing && ['\n', '[['].some(pattern =>
            (this.search.find(pattern, nameStart)?.start ?? closing.start) < closing.start);
        return closing && !isInterrupted ? closing.end : null;
    }

    getMathEnd(offset: number): number | null {
        return this.text.startsWith('$$', offset)
            ? this.getDisplayMathEnd(offset)
            : this.getInlineMathEnd(offset);
    }

    getHtmlTagEnd(offset: number): number | null {
        if (this.text.startsWith(HTML_COMMENT, offset)) {
            return this.search.find('-->', offset + HTML_COMMENT.length)?.end ?? null;
        }
        const tag = this.text.slice(offset).match(HTML_TAG)?.[0];
        return tag ? offset + tag.length : null;
    }

    getVerbatimHtmlEnd(offset: number): number | null {
        if (this.text.startsWith('<?', offset)) {
            return this.search.find('?>', offset + 2)?.end ?? null;
        }
        const tag = this.text.slice(offset).match(VERBATIM_TAG);
        const content = tag && this.search.find('>', offset + tag[0].length);
        return content
            ? this.search.find(VERBATIM_TAG_END[tag[1].toLowerCase()], content.end)?.end ?? null
            : null;
    }

    /** Optional arguments precede the braced ones, so `\foo{x}[y]` ends before `[y]`. */
    getTexCommandEnd(offset: number): number | null {
        const { text } = this;
        const command = text.slice(offset).match(TEX_COMMAND);
        if (!command) {
            return null;
        }
        if (command[1] === 'begin' || command[1] === 'end') {
            return this.getTexEnvironmentEnd(offset);
        }
        const nameEnd = offset + command[0].length;
        const spacing = text.slice(nameEnd).match(TEX_COMMAND_SPACING)?.[0].length ?? 0;
        const start = nameEnd + spacing;
        const optionsEnd = takesPandocTexOptions(command[1])
            ? this.skipArguments(start, '[', ']')
            : start;
        const end = this.skipArguments(optionsEnd, '{', '}');
        return end === start ? nameEnd : end;
    }

    private getDisplayMathEnd(offset: number): number | null {
        const closing = this.search.find('$$', offset + 3);
        const blankLine = this.search.find(BLANK_LINE_BEFORE_LINE, offset);
        return !closing || (blankLine && blankLine.end <= closing.start) ? null : closing.end;
    }

    /** `$5 and $6` is text: closing dollars reject preceding space and a following digit. */
    private getInlineMathEnd(offset: number): number | null {
        const { text } = this;
        if (/\s/.test(text[offset + 1] ?? ' ')) {
            return null;
        }
        const passed: number[] = [];
        let end: number | null = null;
        for (let cursor = offset + 1; cursor < text.length;) {
            const known = this.mathEnds.get(cursor);
            if (known !== undefined) {
                end = known;
                break;
            }
            passed.push(cursor);
            if (text[cursor] === '$') {
                end = /\d/.test(text[cursor + 1] ?? '') ? null : cursor + 1;
                break;
            }
            const spacing = /\s/.test(text[cursor])
                ? text.slice(cursor).match(/^\s+/)?.[0] ?? ''
                : '';
            cursor += spacing.length || (text[cursor] === '\\' ? 2 : 1);
            if (spacing && (text[cursor] === '$' || /\n[ \t]*\n/.test(spacing))) {
                break;
            }
        }
        passed.forEach(passedOffset => this.mathEnds.set(passedOffset, end));
        return end;
    }

    private getTexEnvironmentEnd(offset: number): number | null {
        const nameStart = offset + TEX_ENVIRONMENT.length;
        const nameEnd = this.text.startsWith(TEX_ENVIRONMENT, offset)
            ? this.search.find('}', nameStart)?.start ?? nameStart
            : nameStart;
        const name = this.text.slice(nameStart, nameEnd);
        this.environmentEnds ??= getEnvironmentEnds(this.text);
        return name === '' || (this.environmentEnds.get(name) ?? -1) < nameEnd
            ? null
            : this.search.find(getEnvironmentEnd(name), nameEnd)?.end ?? null;
    }

    private skipArguments(offset: number, opening: string, closing: string): number {
        let end = offset;
        while (this.text[end] === opening) {
            if (!this.argumentEnds.has(end)) {
                this.readArgument(end, opening, closing);
            }
            const argumentEnd = this.argumentEnds.get(end) ?? null;
            if (argumentEnd === null) {
                break;
            }
            end = argumentEnd;
        }
        return end;
    }

    /** Read an argument, and all brackets in it. */
    private readArgument(offset: number, opening: string, closing: string): void {
        const { text } = this;
        const open: number[] = [];
        for (let cursor = offset; cursor < text.length; cursor++) {
            if (text[cursor] === '\\') {
                cursor++;
            } else if (text[cursor] === opening) {
                open.push(cursor);
            } else if (text[cursor] === closing) {
                this.argumentEnds.set(open.pop() as number, cursor + 1);
                if (open.length === 0) {
                    return;
                }
            } else if (text[cursor] === '\n' &&
                this.search.find(BLANK_LINE, cursor)?.start === cursor) {
                break;
            }
        }
        open.forEach(start => this.argumentEnds.set(start, null));
    }
}

/** All backticks of a text which stand next to each other, by their number. */
class BacktickRuns {
    private readonly starts: number[] = [];
    private readonly ends: number[] = [];
    private readonly startsByLength = new Map<number, number[]>();

    constructor(text: string) {
        for (let start = text.indexOf('`'); start >= 0;) {
            let end = start + 1;
            while (text[end] === '`') {
                end++;
            }
            this.starts.push(start);
            this.ends.push(end);
            const starts = this.startsByLength.get(end - start) ?? [];
            starts.push(start);
            this.startsByLength.set(end - start, starts);
            start = text.indexOf('`', end);
        }
    }

    /** Get the end of the backticks at an offset, which can be in the middle of them. */
    getEnd(offset: number): number {
        return this.ends[findFirstIndex(this.starts, offset + 1) - 1];
    }

    /** Find exactly this many backticks at or after an offset. */
    findStart(from: number, length: number): number | null {
        const starts = this.startsByLength.get(length) ?? [];
        return starts[findFirstIndex(starts, from)] ?? null;
    }
}

function getEscapeEnd(text: string, offset: number): number | null {
    const escaped = text.slice(offset + 1, offset + 3).match(/^[^\p{L}\p{N}\n\r]/u)?.[0];
    return escaped ? offset + 1 + escaped.length : null;
}
