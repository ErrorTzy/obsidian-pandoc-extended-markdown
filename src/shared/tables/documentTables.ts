import type {
    PandocTable,
    PandocTableCell,
    PandocTablePosition
} from './types';

import { walkPandocBlocks } from './blockWalker';
import type {
    PandocBlockContainer,
    PandocBlockOptions,
    PandocContainerContext,
    PandocNote
} from './blockWalker';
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
    inDefinition: boolean;
    /** The footnote which contains the table, and is rendered elsewhere. */
    note: PandocNote | null;
}

export interface TableDocument {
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
    const start = getFrontMatterEnd(documentLines);
    const lines = documentLines.slice(start).map((line, index) => ({
        text: expandTabs(line),
        line: start + index,
        offset: 0
    }));
    walkPandocBlocks(lines, options, {
        onTable: (container, table) => result.tables.push({
            table: locateTable(table, container, documentLines),
            contained: getContainedLines(container, table),
            containerColumns: container.lines[table.gridStartLine].offset,
            quoteDepth: container.quoteDepth,
            fencedDivDepth: container.fencedDivDepth,
            inDefinition: container.inDefinition,
            note: container.note
        }),
        onReference: (container, first, last) => {
            result.linkDefinitions.push(container.texts.slice(first, last + 1).join('\n'));
        },
        onNote: label => result.noteLabels.add(label)
    });
    result.tables.sort((left, right) => left.table.startLine - right.table.startLine);
    return result;
}

/** Select the link definitions whose label occurs in a source text. */
export function getUsedLinkDefinitions(definitions: readonly string[], source: string): string[] {
    const text = source.toLowerCase();
    return definitions.filter(definition => {
        const label = definition.match(/^\s*(\[[^\]]+\]):/)?.[1];
        return label !== undefined && text.includes(label.toLowerCase());
    });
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
