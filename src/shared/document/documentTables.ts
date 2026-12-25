import type { PandocTable } from '../tables/types';

import { parseFencedDivOpening } from '../fencedDivs/openingParser';
import { walkPandocBlocks } from '../blocks/blockWalker';
import type {
    PandocBlockContainer,
    PandocBlockOptions,
    PandocContainerContext,
    PandocContainerLine,
    PandocNote
} from '../blocks/blockWalker';
import { countNoteReferences } from '../inline/noteReferences';
import { createDocumentLines } from '../blocks/sourceLines';

/** The lines of a table and its caption, without the markup of their container. */
export interface ContainedTableLines {
    texts: string[];
    /** Columns of container markup removed from each line. */
    offsets: number[];
    context: PandocContainerContext;
}

/** A table with its place in a document. */
export interface DocumentTable {
    /** What to render. Its positions are those in its container. For edits, use `PandocTableEditor`. */
    table: PandocTable;
    /** Lines of the document, including the caption. */
    startLine: number;
    endLine: number;
    contained: ContainedTableLines;
    /** Columns of container markup or indentation before the table. */
    containerColumns: number;
    quoteDepth: number;
    fencedDivDepth: number;
    /** The classes of the innermost fenced div around the table. */
    fencedDivClasses: string[];
    inDefinition: boolean;
    /** The footnote which contains the table, and is rendered elsewhere. */
    note: PandocNote | null;
}

export interface TableDocument {
    /** In the order of their lines. */
    tables: DocumentTable[];
    /** Sources of link reference definitions, which table cells may refer to. */
    linkDefinitions: string[];
    /** Footnote definitions. */
    notes: PandocNote[];
    noteLabels: Set<string>;
}

/** Locate the tables of a document, and the definitions needed to render them. */
export function parseTableDocument(
    documentLines: readonly string[],
    options: PandocBlockOptions
): TableDocument {
    return findTables(createDocumentLines(documentLines), options);
}

/** Locate the tables in the lines of a document, or of a part of one. */
export function findTables(lines: PandocContainerLine[], options: PandocBlockOptions): TableDocument {
    const result: TableDocument = {
        tables: [],
        linkDefinitions: [],
        notes: [],
        noteLabels: new Set()
    };
    /** The classes of each open div. Those which ended are only replaced by the next ones. */
    const divClasses: string[][] = [];
    walkPandocBlocks(lines, options, {
        onFencedDiv: ({ fencedDivDepth, texts }, index, isOpening) => {
            if (isOpening) {
                divClasses[fencedDivDepth] = parseFencedDivOpening(texts[index])?.classes ?? [];
            }
        },
        onTable: (container, table) => result.tables.push({
            table,
            startLine: container.lines[table.startLine].line,
            endLine: container.lines[table.endLine].line,
            contained: getContainedLines(container, table),
            containerColumns: container.lines[table.gridStartLine].offset,
            quoteDepth: container.quoteDepth,
            fencedDivDepth: container.fencedDivDepth,
            fencedDivClasses: divClasses[container.fencedDivDepth - 1] ?? [],
            inDefinition: container.inDefinition,
            note: container.note
        }),
        onReference: (container, first, last) => {
            result.linkDefinitions.push(container.texts.slice(first, last + 1).join('\n'));
        },
        onNote: note => {
            result.notes.push(note);
            result.noteLabels.add(note.label);
        }
    });
    result.tables.sort((left, right) => left.startLine - right.startLine);
    return result;
}

/** The key of definitions with escapes or bracket pairs in their label, which are always used. */
const UNUSUAL_LABEL = '';
/** Positions of link definitions by label, as all tables of a document share them. */
const definitionIndexes = new WeakMap<readonly string[], Map<string, number[]>>();

/** Select the link definitions whose label occurs in a source text. */
export function getUsedLinkDefinitions(definitions: readonly string[], source: string): string[] {
    const indexes = getDefinitionIndexes(definitions);
    const used = new Set(indexes.get(UNUSUAL_LABEL));
    for (const [bracketed] of normalizeLabels(source).matchAll(/\[[^\]]+\]/g)) {
        // A label may contain opening brackets, but may also start at any of them.
        for (let start = 0; start >= 0; start = bracketed.indexOf('[', start + 1)) {
            indexes.get(bracketed.slice(start))?.forEach(index => used.add(index));
        }
    }
    return Array.from(used).sort((left, right) => left - right).map(index => definitions[index]);
}

/** Labels match in any case, and across the lines of a quote. */
function normalizeLabels(source: string): string {
    return source.replace(/\s*\n[\s>]*|\s+/g, ' ').toLowerCase();
}

function getDefinitionIndexes(definitions: readonly string[]): Map<string, number[]> {
    let indexes = definitionIndexes.get(definitions);
    if (!indexes) {
        indexes = new Map();
        for (const [index, definition] of definitions.entries()) {
            if (!/^\s*\[/.test(definition)) {
                continue;
            }
            const label = definition.match(/^\s*(\[[^\]\\]+\]):/)?.[1];
            const key = label === undefined ? UNUSUAL_LABEL : normalizeLabels(label);
            const sameLabel = indexes.get(key);
            if (sameLabel) {
                sameLabel.push(index);
            } else {
                indexes.set(key, [index]);
            }
        }
        definitionIndexes.set(definitions, indexes);
    }
    return indexes;
}

/**
 * Return a function which counts the footnote references before the first line of a
 * table. The first call counts them for all tables, so that each line is read once.
 */
export function createNoteCounter(
    lines: readonly string[],
    { tables, noteLabels }: Pick<TableDocument, 'tables' | 'noteLabels'>
): (startLine: number) => number {
    let counts: Map<number, number> | null = null;
    const countAll = (): Map<number, number> => {
        let count = 0;
        let previousLine = 0;
        return new Map(tables.map(({ startLine }) => {
            const text = lines.slice(previousLine, startLine).join('\n');
            count += countNoteReferences(text, noteLabels);
            previousLine = startLine;
            return [startLine, count];
        }));
    };
    return startLine => {
        counts ??= countAll();
        return counts.get(startLine) ?? 0;
    };
}

function getContainedLines(
    { lines, texts, fencedDivDepth, inList }: PandocBlockContainer,
    { startLine, endLine }: PandocTable
): ContainedTableLines {
    return {
        texts: texts.slice(startLine, endLine + 1),
        offsets: lines.slice(startLine, endLine + 1).map(line => line.offset),
        context: { fencedDivDepth, inList }
    };
}
