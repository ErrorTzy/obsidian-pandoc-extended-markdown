/**
 * Inline constructs whose contents hide table and caption delimiters. Each
 * function returns the offset after the construct, or null when none starts here.
 */

const HTML_TAG = /^(?:<[A-Za-z][\w:-]*(?:\s+[\w:@.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>|<\/[A-Za-z][\w:-]*\s*>|<!--[\s\S]*?-->)/;
const TEX_COMMAND = /^\\[A-Za-z]+\*?/;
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

function getTexCommandEnd(text: string, offset: number): number | null {
    const command = text.slice(offset).match(TEX_COMMAND)?.[0];
    if (!command) {
        return null;
    }
    let end = offset + command.length;
    while (text[end] === '{' || text[end] === '[') {
        const argumentEnd = getBalancedEnd(text, end, text[end], text[end] === '{' ? '}' : ']');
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
