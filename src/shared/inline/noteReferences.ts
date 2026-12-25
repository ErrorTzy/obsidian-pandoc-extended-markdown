import { BracketReader } from './bracketReader';
import { readInlineChunk } from './inlineChunks';

const NOTE_LABEL = /\[\^([^\s^[\]]+)\]/y;
const CONTAINER_MARKUP = /^(?:[\s>]|(?:[-+*:~]|\d+[.)])\s)*$/;
export const INLINE_NOTE_START = '^[';
/** Characters which start a footnote reference, or an inline construct which hides one. */
const POSSIBLE_START = /[[^`$<\\]/g;

export interface NoteReference {
    /** The label is null for an inline note. */
    label: string | null;
    start: number;
    end: number;
}

/** Read the label of a footnote like `[^label]`, whether or not there is one. */
export function readNoteLabel(source: string, offset: number): string | null {
    NOTE_LABEL.lastIndex = offset;
    return NOTE_LABEL.exec(source)?.[1] ?? null;
}

export function getNoteReferenceEnd(source: string, offset: number): number | null {
    const label = readNoteLabel(source, offset);
    return label === null ? null : offset + `[^${label}]`.length;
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

/** Whether there are only the marks of quotes and lists before an offset in its line. */
function startsBlock(source: string, offset: number): boolean {
    const lineStart = source.lastIndexOf('\n', offset - 1) + 1;
    return CONTAINER_MARKUP.test(source.slice(lineStart, offset));
}

function readNoteReference(
    source: string,
    start: number,
    noteLabels: ReadonlySet<string>,
    brackets: BracketReader
): NoteReference | null {
    const label = readNoteLabel(source, start);
    if (label !== null && noteLabels.has(label)) {
        const labelEnd = start + `[^${label}]`.length;
        const isDefinition = source[labelEnd] === ':' && startsBlock(source, start);
        return isDefinition ? null : { label, start, end: labelEnd };
    }
    const end = source.startsWith(INLINE_NOTE_START, start) ? brackets.getBracketEnd(start + 1) : null;
    return end === null ? null : { label: null, start, end };
}
