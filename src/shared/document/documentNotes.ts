import type {
    PandocBlockContainer,
    PandocBlockOptions,
    PandocNote
} from '../blocks/blockWalker';
import type { PandocTable, PandocTablePosition } from '../tables/types';

import { MAX_CONTAINER_DEPTH, walkPandocBlocks } from '../blocks/blockWalker';
import { createDocumentLines, getRawColumn } from '../blocks/sourceLines';
import { findNoteReferences, INLINE_NOTE_START } from '../inline/noteReferences';
import { getPandocTableCells } from '../tables/types';
import { findFirstIndex, getLineOffsets } from '../inline/textSearch';

/** A footnote definition, whose text is without blank lines around it. */
export interface DefinedNote extends PandocNote {
    /** Where the first reference to it ends in the source, or null if there is none. */
    referenceEnd: { line: number; ch: number } | null;
}

/** Text which can refer to notes. */
interface TextRun {
    text: string;
    /** Where each of its lines starts, in columns. */
    positions: PandocTablePosition[];
}

const REFERENCE_START = '[^';

/** Find the footnote definitions of a document, except those in tables, in their order. */
export function readDefinedNotes(text: string, options: PandocBlockOptions): DefinedNote[] {
    if (!text.includes(REFERENCE_START)) {
        return [];
    }
    const lines = text.split('\n');
    const notes: PandocNote[] = [];
    const runs: TextRun[] = [];
    const addRun = (container: PandocBlockContainer, run: TextRun): void => {
        // Pandoc does not resolve references to notes in other ones.
        if (container.note || !run.text.includes(REFERENCE_START)) {
            return;
        }
        const positions = run.positions.map(({ line, column }) => ({
            line: container.lines[line].line,
            column: container.lines[line].offset + column
        }));
        runs.push({ text: run.text, positions });
    };
    walkPandocBlocks(createDocumentLines(lines), options, {
        onNote: note => notes.push(note),
        onInlines: (container, start, end) => {
            const texts = container.texts.slice(start, end + 1);
            addRun(container, {
                text: texts.join('\n'),
                positions: texts.map((_, index) => ({ line: start + index, column: 0 }))
            });
        },
        onTable: (container, table) => readTable(table).forEach(run => addRun(container, run))
    });
    // References are read last, as notes can be defined after them.
    const ends = findReferenceEnds(runs, new Set(notes.map(({ label }) => label)));
    return notes.map(note => {
        const end = ends.get(note.label);
        return {
            ...note,
            text: note.text.replace(/^\s*\n/, '').trimEnd(),
            referenceEnd: end ? { line: end.line, ch: getRawColumn(lines[end.line], end.column) } : null
        };
    });
}

function readTable(table: PandocTable): TextRun[] {
    const cells = getPandocTableCells(table).map(({ source, positions }) => ({ text: source, positions }));
    if (!table.caption) {
        return cells;
    }
    const { source, position } = table.caption;
    // Only the first line has a marker in front of the text.
    const positions = source.split('\n').map((_, index) =>
        index === 0 ? position : { line: position.line + index, column: 0 });
    return [{ text: source, positions }, ...cells];
}

/** Find where the first reference to each note ends. */
function findReferenceEnds(
    runs: readonly TextRun[],
    labels: ReadonlySet<string>
): Map<string, PandocTablePosition> {
    const ends = new Map<string, PandocTablePosition>();
    runs.forEach(({ text, positions }) => {
        const offsets = getLineOffsets(text);
        findLabelEnds(text, labels).forEach(({ label, end }) => {
            const index = findFirstIndex(offsets, end) - 1;
            const { line, column } = positions[Math.min(index, positions.length - 1)];
            const position = { line, column: column + end - offsets[index] };
            const first = ends.get(label);
            // The caption of a table can be below its cells.
            if (!first || line < first.line || line === first.line && position.column < first.column) {
                ends.set(label, position);
            }
        });
    });
    return ends;
}

/** Find the references to notes in a text, also those in inline notes. */
function findLabelEnds(
    text: string,
    labels: ReadonlySet<string>,
    depth = 0
): Array<{ label: string; end: number }> {
    return depth > MAX_CONTAINER_DEPTH ? [] : findNoteReferences(text, labels).flatMap(({ label, start, end }) => {
        if (label !== null) {
            return [{ label, end }];
        }
        const contentStart = start + INLINE_NOTE_START.length;
        return findLabelEnds(text.slice(contentStart, end - 1), labels, depth + 1)
            .map(inner => ({ label: inner.label, end: contentStart + inner.end }));
    });
}
