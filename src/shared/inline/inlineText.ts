/** Gets the text of inline Markdown without its markup, like `pandoc.utils.stringify()`. */
import { readInlineChunk } from './inlineChunks';
import { renderPandocDashRun } from './smartDash';

const LINK = /!?\[([^[\]]*)\](?:\([^()]*\)|\{[^{}]*\})/g;
/**
 * What delimits text, from the outside to the inside of what can be nested. The second group is the
 * text. An underscore after a word is matched without groups, as it delimits nothing.
 */
const DELIMITED = [
    /(\*\*|~~)(?=\S)(.*?\S)\1/g,
    /(\*)(?=\S)(.*?\S)\1/g,
    /[\p{L}\p{N}]_|(__?)(?=\S)(.*?\S)\1(?![\p{L}\p{N}])/gu,
    /(\^|~)(\S+?)\1/g
];
const DASHES = /-{2,}/g;
/** Stands for text which is no Markdown. */
const LITERAL = '\uFFFC';

/** Quotes stay straight, as everywhere in the views. */
export function getInlineText(source: string): string {
    const literals: string[] = [];
    let text = '';
    for (let offset = 0; offset < source.length;) {
        const literal = readLiteral(source, offset);
        if (literal) {
            literals.push(literal.text);
        }
        text += literal ? LITERAL : source[offset];
        offset = literal?.end ?? offset + 1;
    }
    return DELIMITED
        .reduce((shown, pattern) => shown.replace(pattern, takeDelimitedText), text.replace(LINK, '$1'))
        .replace(DASHES, renderPandocDashRun)
        .replace(/\.{3}/g, '\u2026')
        .split(LITERAL)
        .map((part, index) => part + (literals[index] ?? ''))
        .join('');
}

function takeDelimitedText(match: string, _delimiter?: string, text?: string): string {
    return text ?? match;
}

function readLiteral(source: string, offset: number): { text: string; end: number } | null {
    if (source[offset] === LITERAL) {
        return { text: LITERAL, end: offset + 1 };
    }
    const chunk = readInlineChunk(source, offset);
    if (!chunk) {
        return null;
    }
    const content = source.slice(offset, chunk.end);
    switch (chunk.kind) {
        case 'code':
            return { text: content.replace(/^`+|`+$/g, '').trim(), end: chunk.end };
        case 'math':
            return { text: content.replace(/^\$+|\$+$/g, ''), end: chunk.end };
        case 'escape':
            return { text: content.slice(1), end: chunk.end };
        default:
            return { text: '', end: chunk.end };
    }
}
