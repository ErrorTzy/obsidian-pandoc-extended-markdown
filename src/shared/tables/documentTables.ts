import type {
    PandocTable,
    PandocTableCell,
    PandocTablePosition
} from './types';

import { parseFencedDivOpening } from '../../live-preview/pipeline/structural/fencedDiv/parser';
import { walkPandocBlocks } from './blockWalker';
import type {
    PandocBlockContainer,
    PandocBlockOptions,
    PandocContainerContext,
    PandocContainerLine,
    PandocNote
} from './blockWalker';
import { countNoteReferences } from './noteReferences';
import { expandTabs } from './sourceLines';

/** The lines of a table and its caption, without the markup of their container. */
export interface ContainedTableLines {
    texts: string[];
    /** Columns of container markup removed from each line. */
    offsets: number[];
    context: PandocContainerContext;
}

/** A table whose positions refer to raw document lines and columns. */
export interface DocumentTable {
    table: PandocTable;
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
    noteLabels: Set<string>;
}

/** Locate the tables of a document, and the definitions needed to render them. */
export function parseTableDocument(
    documentLines: readonly string[],
    options: PandocBlockOptions
): TableDocument {
    const result: TableDocument = {
        tables: [],
        linkDefinitions: [],
        noteLabels: new Set()
    };
    /** The classes of each open div. Those which ended are only replaced by the next ones. */
    const divClasses: string[][] = [];
    walkPandocBlocks(createDocumentLines(documentLines), options, {
        onFencedDiv: ({ fencedDivDepth, texts }, index, isOpening) => {
            if (isOpening) {
                divClasses[fencedDivDepth] = parseFencedDivOpening(texts[index])?.classes ?? [];
            }
        },
        onTable: (container, table) => result.tables.push({
            table: locateTable(table, container, documentLines),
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
        onNote: ({ label }) => result.noteLabels.add(label)
    });
    result.tables.sort((left, right) => left.table.startLine - right.table.startLine);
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
        return new Map(tables.map(({ table: { startLine } }) => {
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

/** Prepare the lines of a document, apart from its properties, for the block walker. */
export function createDocumentLines(documentLines: readonly string[]): PandocContainerLine[] {
    const start = getFrontMatterEnd(documentLines);
    return documentLines.slice(start).map((line, index) => ({
        text: expandTabs(line),
        line: start + index,
        offset: 0
    }));
}

/** Obsidian reads properties from any delimited block on the first line. */
function getFrontMatterEnd(lines: readonly string[]): number {
    if (lines[0]?.trimEnd() !== '---') {
        return 0;
    }
    const closing = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---');
    return closing + 1;
}

/** Convert a table's container-relative positions to raw document positions. */
function locateTable(
    table: PandocTable,
    container: PandocBlockContainer,
    documentLines: readonly string[]
): PandocTable {
    const locateLine = (line: number): number => container.lines[line].line;
    const locate = (position: PandocTablePosition): PandocTablePosition => {
        const { line, offset } = container.lines[position.line];
        return { line, column: getRawColumn(documentLines[line], offset + position.column) };
    };
    const locateRows = (rows: PandocTableCell[][]): PandocTableCell[][] =>
        rows.map(row => row.map(cell => ({
            ...cell,
            positions: cell.positions.map(locate),
            area: null
        })));

    return {
        ...table,
        head: locateRows(table.head),
        body: locateRows(table.body),
        foot: locateRows(table.foot),
        caption: table.caption && {
            ...table.caption,
            position: locate(table.caption.position),
            startLine: locateLine(table.caption.startLine),
            endLine: locateLine(table.caption.endLine)
        },
        startLine: locateLine(table.startLine),
        endLine: locateLine(table.endLine),
        gridStartLine: locateLine(table.gridStartLine),
        gridEndLine: locateLine(table.gridEndLine)
    };
}

/** Convert a column in tab-expanded text to an offset in the original line. */
export function getRawColumn(line: string, expandedColumn: number): number {
    if (!line.includes('\t')) {
        return Math.min(expandedColumn, line.length);
    }
    let column = 0;
    for (let offset = 0; offset < line.length; offset++) {
        if (column >= expandedColumn) {
            return offset;
        }
        column += line[offset] === '\t' ? 4 - (column % 4) : 1;
    }
    return line.length;
}
