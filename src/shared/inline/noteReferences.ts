import { BracketReader } from './bracketReader';
import { readInlineChunk } from './inlineChunks';

const NOTE_REFERENCE = /^\[\^([^\s^[\]]+)\](?!:)/;
export const INLINE_NOTE_START = '^[';
/** Characters which start a footnote reference, or an inline construct which hides one. */
const POSSIBLE_START = /[[^`$<\\]/g;

export interface NoteReference {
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

/** Find footnote references and inline notes, except those in other inline notes. */
export function findNoteReferences(source: string, noteLabels: ReadonlySet<string>): NoteReference[] {
    const references: NoteReference[] = [];
    if (!source.includes('[^') && !source.includes(INLINE_NOTE_START)) {
        return references;
    }
    const brackets = new BracketReader(source);
    for (let start = findPossibleStart(source, 0); start !== -1;) {
        const reference = readNoteReference(source, start, noteLabels, brackets);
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
    noteLabels: ReadonlySet<string>,
    brackets: BracketReader
): NoteReference | null {
    const label = source[start] === '['
        ? source.slice(start).match(NOTE_REFERENCE)?.[1]
        : undefined;
    if (label !== undefined && noteLabels.has(label)) {
        return { label, start, end: start + `[^${label}]`.length };
    }
    const end = source.startsWith(INLINE_NOTE_START, start) ? brackets.getBracketEnd(start + 1) : null;
    return end === null ? null : { label: null, start, end };
}
