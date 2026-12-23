import {
    PANDOC_TEXT_COLUMNS,
    createPandocTableCell
} from './types';
import type {
    PandocTableAlignment,
    PandocTableCell,
    PandocTableGrid
} from './types';

import { TracedCell, createCharacterGrid, getCellLines, traceGrid } from './gridTrace';
import type { GridTrace } from './gridTrace';
import { normalizeTableSection } from './tableSections';

const GRID_TOP_LINE = /^\+(?::?-+:?\+)+ *$/;

interface GridPartSeparator {
    row: number;
    alignments: PandocTableAlignment[];
}

type CharacterGrid = ReturnType<typeof createCharacterGrid>;

export function parseGridTable(lines: string[], startLine: number): PandocTableGrid | null {
    const indent = lines[startLine]?.match(/^ {0,3}(?=\+)/)?.[0].length;
    if (indent === undefined || !GRID_TOP_LINE.test(lines[startLine].slice(indent))) {
        return null;
    }

    const tableLines = collectGridLines(lines, startLine, indent);
    if (tableLines.length < 2) {
        return null;
    }
    const grid = createCharacterGrid(tableLines);
    const topAlignments = parseSeparatorAlignments(grid[0], '-') ?? [];
    const separators = grid.flatMap((characters, row) => {
        const alignments = parseSeparatorAlignments(characters, '=');
        return alignments ? [{ row, alignments }] : [];
    });
    [0, ...separators.map(separator => separator.row)].forEach(row => {
        grid[row] = grid[row].map(character =>
            character === '=' || character === ':' ? '-' : character
        );
    });

    const trace = traceGrid(grid);
    if (trace.cells.length === 0) {
        return null;
    }
    const columns = createColumns(trace, separators[0]?.alignments ?? topAlignments);
    const rows = createRows(grid, trace, startLine, indent);
    const parts = splitTableParts(rows, trace, separators);
    return {
        kind: 'grid',
        columns,
        head: normalizeTableSection(parts.head, columns.length),
        body: normalizeTableSection(parts.body, columns.length),
        foot: normalizeTableSection(parts.foot, columns.length),
        startLine,
        endLine: startLine + tableLines.length - 1
    };
}

/** A uniformly indented table must keep the same indentation on every line. */
function collectGridLines(lines: string[], startLine: number, indent: number): string[] {
    const tableLines: string[] = [];
    for (let index = startLine; index < lines.length; index++) {
        const line = lines[index];
        if (line.slice(0, indent).trim() !== '' || !/^[+|]/.test(line.slice(indent))) {
            break;
        }
        tableLines.push(line.slice(indent).trimEnd());
    }
    return tableLines;
}

/** Return the segment alignments of a complete `+---+`/`+===+` separator line. */
function parseSeparatorAlignments(
    characters: Array<string | null>,
    border: '-' | '='
): PandocTableAlignment[] | null {
    if (characters[0] !== '+') {
        return null;
    }
    const alignments: PandocTableAlignment[] = [];
    const lastColumn = characters.length - 1;
    let start = 1;
    while (start < lastColumn) {
        let end = start + 1;
        while (characters[end] === border) {
            end++;
        }
        const alignsRight = characters[end] === ':' && characters[end + 1] === '+';
        if (alignsRight) {
            end++;
        }
        if (characters[end] !== '+') {
            return null;
        }
        alignments.push(getAlignment(characters[start] === ':', alignsRight));
        start = end + 1;
    }
    return alignments;
}

function getAlignment(left: boolean, right: boolean): PandocTableAlignment {
    if (left && right) {
        return 'center';
    }
    if (left) {
        return 'left';
    }
    return right ? 'right' : 'default';
}

/**
 * Alignments apply to columns by position, as in gridtables 0.1.1.0 (Pandoc 3.11).
 * Later versions instead give a segment's alignment to every column it spans.
 */
function createColumns(
    trace: GridTrace,
    alignments: PandocTableAlignment[]
): PandocTableGrid['columns'] {
    const boundaries = trace.columnSeparators;
    // Include the width of one separator, as Pandoc's reader does.
    const widths = boundaries.slice(1).map((right, index) => right - boundaries[index]);
    const totalWidth = widths.reduce((total, width) => total + width, 0);
    const pageWidth = Math.max(totalWidth + widths.length - 2, PANDOC_TEXT_COLUMNS);
    return widths.map((width, index) => ({
        alignment: alignments[index] ?? 'default',
        width: width / pageWidth
    }));
}

function createRows(
    grid: CharacterGrid,
    trace: GridTrace,
    startLine: number,
    indent: number
): PandocTableCell[][] {
    const rowIndex = new Map(trace.rowSeparators.map((row, index) => [row, index]));
    const columnIndex = new Map(trace.columnSeparators.map((column, index) => [column, index]));
    const rowCount = trace.rowSeparators.length - 1;
    const columnCount = trace.columnSeparators.length - 1;
    // `undefined` marks an unassigned slot; `null` one covered by a spanning cell.
    const slots: Array<Array<PandocTableCell | null | undefined>> = Array.from(
        { length: rowCount },
        () => Array.from({ length: columnCount }, () => undefined)
    );

    trace.cells.forEach(cell => {
        const row = rowIndex.get(cell.top) as number;
        const column = columnIndex.get(cell.left) as number;
        const rowSpan = (rowIndex.get(cell.bottom) as number) - row;
        const colSpan = (columnIndex.get(cell.right) as number) - column;
        for (let y = row; y < row + rowSpan; y++) {
            for (let x = column; x < column + colSpan; x++) {
                slots[y][x] = null;
            }
        }
        slots[row][column] = createCell(grid, cell, rowSpan, colSpan, startLine, indent);
    });

    return slots.map(row => row
        .filter((cell): cell is PandocTableCell | undefined => cell !== null)
        .map(cell => cell ?? createPandocTableCell())
    );
}

function createCell(
    grid: CharacterGrid,
    cell: TracedCell,
    rowSpan: number,
    colSpan: number,
    startLine: number,
    indent: number
): PandocTableCell {
    const rawLines = getCellLines(grid, cell).map(line => line.trimEnd());
    const hasPadding = rawLines.every(line => line === '' || line.startsWith(' '));
    const lines = hasPadding ? rawLines.map(line => line.slice(1)) : rawLines;
    const source = lines.join('\n').replace(/\n+$/, '');
    const positions = source.split('\n').map((_, index) => {
        const row = cell.top + 1 + index;
        const textBefore = grid[row].slice(0, cell.left + 1).join('');
        return {
            line: startLine + row,
            column: indent + textBefore.length + (hasPadding ? 1 : 0)
        };
    });
    return {
        ...createPandocTableCell(source, positions, {
            top: startLine + cell.top + 1,
            bottom: startLine + cell.bottom - 1,
            left: indent + cell.left + 1,
            right: indent + cell.right
        }),
        rowSpan,
        colSpan
    };
}

/** The first `=` line ends the header; a final pair of `=` lines encloses the foot. */
function splitTableParts(
    rows: PandocTableCell[][],
    trace: GridTrace,
    separators: GridPartSeparator[]
): Pick<PandocTableGrid, 'head' | 'body' | 'foot'> {
    const headLength = separators.length > 0
        ? Math.max(trace.rowSeparators.indexOf(separators[0].row), 0)
        : 0;
    const lastSeparator = separators[separators.length - 1];
    const lastRow = trace.rowSeparators[trace.rowSeparators.length - 1];
    const footStart = separators.length > 1 && lastSeparator.row === lastRow
        ? trace.rowSeparators.indexOf(separators[separators.length - 2].row)
        : -1;

    const head = rows.slice(0, headLength);
    const bodyEnd = footStart === -1 ? rows.length : Math.max(footStart, headLength);
    return {
        head: isRemovableHeader(head) ? [] : head,
        body: rows.slice(headLength, bodyEnd),
        foot: rows.slice(bodyEnd)
    };
}

/** Pandoc removes a single header row made only of plain empty cells. */
function isRemovableHeader(head: PandocTableCell[][]): boolean {
    return head.length === 1 && head[0].every(cell =>
        cell.rowSpan === 1 && cell.colSpan === 1 && cell.source.trim() === ''
    );
}
