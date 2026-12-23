import { readInlineChunk } from './inlineChunks';

const NOTE_REFERENCE = /^\[\^([^\s^[\]]+)\](?!:)/;
/** Characters which start a footnote reference, or an inline construct which hides one. */
const POSSIBLE_START = /[[^`$<\\]/g;

interface NoteReference {
    /** The label is null for an inline note. */
    label: string | null;
    start: number;
    end: number;
}

/**
 * Replace footnote references and inline notes in document order. Pandoc numbers
 * every occurrence, so the callback decides what each one becomes.
 */
export function replaceNoteReferences(
    source: string,
    noteLabels: ReadonlySet<string>,
    replace: (label: string | null) => string
): string {
    let result = '';
    let position = 0;
    findNoteReferences(source, noteLabels).forEach(({ label, start, end }) => {
        result += source.slice(position, start) + replace(label);
        position = end;
    });
    return result + source.slice(position);
}

export function countNoteReferences(source: string, noteLabels: ReadonlySet<string>): number {
    return findNoteReferences(source, noteLabels).length;
}

function findNoteReferences(source: string, noteLabels: ReadonlySet<string>): NoteReference[] {
    const references: NoteReference[] = [];
    if (!source.includes('[^') && !source.includes('^[')) {
        return references;
    }
    for (let start = findPossibleStart(source, 0); start !== -1;) {
        const reference = readNoteReference(source, start, noteLabels);
        if (reference) {
            references.push(reference);
        }
        const end = reference?.end ?? readInlineChunk(source, start)?.end ?? start + 1;
        start = findPossibleStart(source, end);
    }
    return references;
}

function findPossibleStart(source: string, offset: number): number {
    POSSIBLE_START.lastIndex = offset;
    return POSSIBLE_START.exec(source)?.index ?? -1;
}

function readNoteReference(
    source: string,
    start: number,
    noteLabels: ReadonlySet<string>
): NoteReference | null {
    const label = source[start] === '['
        ? source.slice(start).match(NOTE_REFERENCE)?.[1]
        : undefined;
    if (label !== undefined && noteLabels.has(label)) {
        return { label, start, end: start + `[^${label}]`.length };
    }
    const end = source.startsWith('^[', start) ? getInlineNoteEnd(source, start + 1) : null;
    return end === null ? null : { label: null, start, end };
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
