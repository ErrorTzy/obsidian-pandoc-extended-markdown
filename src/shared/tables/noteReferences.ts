import { readInlineChunk } from './inlineChunks';

const NOTE_REFERENCE = /^\[\^([^\s^[\]]+)\](?!:)/;

/**
 * Replace footnote references and inline notes in document order. Pandoc numbers
 * every occurrence, so the callback decides what each one becomes.
 */
export function replaceNoteReferences(
    source: string,
    noteLabels: ReadonlySet<string>,
    replace: (label: string | null) => string
): string {
    if (!source.includes('[^') && !source.includes('^[')) {
        return source;
    }
    let result = '';
    for (let offset = 0; offset < source.length;) {
        const label = source[offset] === '['
            ? source.slice(offset).match(NOTE_REFERENCE)?.[1]
            : undefined;
        if (label !== undefined && noteLabels.has(label)) {
            result += replace(label);
            offset += `[^${label}]`.length;
            continue;
        }
        const noteEnd = source.startsWith('^[', offset)
            ? getInlineNoteEnd(source, offset + 1)
            : null;
        if (noteEnd !== null) {
            result += replace(null);
            offset = noteEnd;
            continue;
        }
        const end = readInlineChunk(source, offset)?.end ?? offset + 1;
        result += source.slice(offset, end);
        offset = end;
    }
    return result;
}

export function countNoteReferences(source: string, noteLabels: ReadonlySet<string>): number {
    let count = 0;
    replaceNoteReferences(source, noteLabels, () => {
        count++;
        return '';
    });
    return count;
}

function getInlineNoteEnd(source: string, openingBracket: number): number | null {
    let depth = 0;
    for (let offset = openingBracket; offset < source.length;) {
        if (source[offset] === '[') {
            depth++;
        } else if (source[offset] === ']' && --depth === 0) {
            return offset + 1;
        }
        offset = readInlineChunk(source, offset)?.end ?? offset + 1;
    }
    return null;
}
