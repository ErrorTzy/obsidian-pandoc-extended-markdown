/**
 * Inline constructs whose contents hide table, caption, and span delimiters. Each
 * function returns the offset after the construct, or null when none starts here.
 */
import { takesPandocTexOptions } from '../utils/pandocTexCommandNames';

const HTML_TAG = /^(?:<[A-Za-z][\w:-]*(?:\s+[\w:@.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>|<\/[A-Za-z][\w:-]*\s*>|<!--[\s\S]*?-->)/;
const TEX_COMMAND = /^\\(\p{L}+)\*?/u;
/** TeX ignores spaces, and at most one line break, after the name of a command. */
const TEX_COMMAND_SPACING = /^[ \t]*(?:\n[ \t]*)?(?=[[{])/;
const TEX_ENVIRONMENT = /^\\begin\{([^}]+)\}/;
const BLANK_LINE_AHEAD = /^[ \t]*(?:\n|$)/;

export type InlineChunkKind = 'code' | 'math' | 'html' | 'escape' | 'tex';

export interface InlineChunk {
    kind: InlineChunkKind;
    end: number;
}

export function readInlineChunk(text: string, offset: number): InlineChunk | null {
    switch (text[offset]) {
        case '`':
            return toChunk('code', getCodeSpanEnd(text, offset));
        case '$':
            return toChunk('math', getMathEnd(text, offset));
        case '<':
            return toChunk('html', getHtmlTagEnd(text, offset));
        case '\\':
            return toChunk('escape', getEscapeEnd(text, offset)) ??
                toChunk('tex', getTexCommandEnd(text, offset));
        default:
            return null;
    }
}

function toChunk(kind: InlineChunkKind, end: number | null): InlineChunk | null {
    return end === null ? null : { kind, end };
}

function getCodeSpanEnd(text: string, offset: number): number | null {
    const fence = text.slice(offset).match(/^`+/)?.[0] ?? '';
    let cursor = offset + fence.length;
    while (cursor < text.length) {
        if (text[cursor] === '`') {
            const run = text.slice(cursor).match(/^`+/)?.[0] ?? '';
            cursor += run.length;
            if (run.length === fence.length) {
                return cursor;
            }
            continue;
        }
        if (text[cursor] === '\n' && BLANK_LINE_AHEAD.test(text.slice(cursor + 1))) {
            return null;
        }
        cursor++;
    }
    return null;
}

function getMathEnd(text: string, offset: number): number | null {
    return text.startsWith('$$', offset)
        ? getDisplayMathEnd(text, offset)
        : getInlineMathEnd(text, offset);
}

function getDisplayMathEnd(text: string, offset: number): number | null {
    const end = text.indexOf('$$', offset + 3);
    return end === -1 || /\n[ \t]*\n/.test(text.slice(offset, end)) ? null : end + 2;
}

/** `$5 and $6` is text: closing dollars reject preceding space and a following digit. */
function getInlineMathEnd(text: string, offset: number): number | null {
    let cursor = offset + 1;
    if (cursor >= text.length || /\s/.test(text[cursor])) {
        return null;
    }
    while (cursor < text.length) {
        const character = text[cursor];
        if (character === '$' && cursor > offset + 1) {
            return /\d/.test(text[cursor + 1] ?? '') ? null : cursor + 1;
        }
        if (character === '\\') {
            cursor += 2;
            continue;
        }
        if (/\s/.test(character)) {
            const spacing = text.slice(cursor).match(/^\s+/)?.[0] ?? '';
            if (/\n[ \t]*\n/.test(spacing) || text[cursor + spacing.length] === '$') {
                return null;
            }
            cursor += spacing.length;
            continue;
        }
        cursor++;
    }
    return null;
}

function getHtmlTagEnd(text: string, offset: number): number | null {
    const tag = text.slice(offset).match(HTML_TAG)?.[0];
    return tag ? offset + tag.length : null;
}

function getEscapeEnd(text: string, offset: number): number | null {
    const escaped = text.slice(offset + 1).match(/^[^\p{L}\p{N}\n\r]/u)?.[0];
    return escaped ? offset + 1 + escaped.length : null;
}

/** Optional arguments precede the braced ones, so `\foo{x}[y]` ends before `[y]`. */
function getTexCommandEnd(text: string, offset: number): number | null {
    const remaining = text.slice(offset);
    const command = remaining.match(TEX_COMMAND);
    if (!command) {
        return null;
    }
    if (command[1] === 'begin' || command[1] === 'end') {
        return getTexEnvironmentEnd(remaining, offset);
    }
    const nameEnd = offset + command[0].length;
    const spacing = text.slice(nameEnd).match(TEX_COMMAND_SPACING)?.[0].length ?? 0;
    const start = nameEnd + spacing;
    const optionsEnd = takesPandocTexOptions(command[1])
        ? skipArguments(text, start, '[', ']')
        : start;
    const end = skipArguments(text, optionsEnd, '{', '}');
    return end === start ? nameEnd : end;
}

function getTexEnvironmentEnd(remaining: string, offset: number): number | null {
    const name = remaining.match(TEX_ENVIRONMENT)?.[1];
    const closing = `\\end{${name}}`;
    const index = name === undefined ? -1 : remaining.indexOf(closing);
    return index === -1 ? null : offset + index + closing.length;
}

function skipArguments(text: string, offset: number, opening: string, closing: string): number {
    let end = offset;
    while (text[end] === opening) {
        const argumentEnd = getBalancedEnd(text, end, opening, closing);
        if (argumentEnd === null) {
            break;
        }
        end = argumentEnd;
    }
    return end;
}

function getBalancedEnd(
    text: string,
    offset: number,
    opening: string,
    closing: string
): number | null {
    let depth = 0;
    for (let cursor = offset; cursor < text.length; cursor++) {
        if (text[cursor] === '\\') {
            cursor++;
        } else if (text[cursor] === opening) {
            depth++;
        } else if (text[cursor] === closing && --depth === 0) {
            return cursor + 1;
        } else if (text[cursor] === '\n' && BLANK_LINE_AHEAD.test(text.slice(cursor + 1))) {
            return null;
        }
    }
    return null;
}
