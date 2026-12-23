import type { PandocTable, PandocTableAlignment, PandocTableCell } from '../types';

import { getTextWidth } from '../textWidth';

const MINIMUM_COLUMN_WIDTH = 3;

/** Replace the text of a pipe table cell, reusing its padding where possible. */
export function writePipeCell(
    lines: readonly string[],
    table: PandocTable,
    cell: PandocTableCell,
    source: string
): string[] | null {
    const row = [...table.head, ...table.body].find(cells => cells.includes(cell));
    if (!row) {
        return null;
    }
    const column = row.indexOf(cell);
    const { area } = cell;
    if (!area) {
        return appendPipeCell(lines, row, column, source);
    }

    const before = lines[area.top].slice(0, area.left);
    const after = lines[area.bottom].slice(area.right);
    const oldWidth = area.top === area.bottom
        ? getTextWidth(lines[area.top].slice(area.left, area.right))
        : 0;
    // Without an opening pipe, the first cell starts at the beginning of the line.
    const leftPadding = before.trim() === '' ? 0 : 1;
    const padded = padCell(
        source,
        Math.max(oldWidth, leftPadding + getTextWidth(source) + 1),
        table.columns[column].alignment,
        leftPadding
    );
    const line = `${before}${padded}${after}`;
    return [
        ...lines.slice(0, area.top),
        after ? line : line.trimEnd(),
        ...lines.slice(area.bottom + 1)
    ];
}

/** Insert an empty row below a row of the table. */
export function insertPipeRow(
    lines: readonly string[],
    table: PandocTable,
    rowIndex: number
): string[] | null {
    const row = [...table.head, ...table.body][rowIndex];
    const rowEnd = Math.max(...(row ?? []).map(cell => cell.area?.bottom ?? -1));
    if (rowEnd < 0) {
        return null;
    }
    const delimiterLine = table.body[0]?.[0].area
        ? table.body[0][0].area.top - 1
        : table.gridEndLine;
    const index = rowIndex < table.head.length ? delimiterLine : rowEnd;
    const indentation = lines[table.gridStartLine].match(/^ */)?.[0] ?? '';
    const cells = lines[delimiterLine]
        .trim()
        .replace(/^\||\|$/g, '')
        .split(/[|+]/)
        .map(part => ' '.repeat(Math.max(part.length, MINIMUM_COLUMN_WIDTH)));
    return [
        ...lines.slice(0, index + 1),
        `${indentation}|${cells.join('|')}|`,
        ...lines.slice(index + 1)
    ];
}

/** Rows may leave out their last cells, so these are created when needed. */
function appendPipeCell(
    lines: readonly string[],
    row: PandocTableCell[],
    column: number,
    source: string
): string[] | null {
    const last = [...row].reverse().find(cell => cell.area)?.area;
    if (!last) {
        return null;
    }
    const existing = row.filter(cell => cell.area).length;
    const line = lines[last.bottom].trimEnd();
    const hasClosingPipe = line.length > last.right;
    const missing = Array.from({ length: column - existing }, () => ' | ').join('');
    const appended = hasClosingPipe
        ? `${line}${missing.replace(/ \| /g, '   |')} ${source} |`
        : `${line} | ${missing}${source}`;
    return [
        ...lines.slice(0, last.bottom),
        appended,
        ...lines.slice(last.bottom + 1)
    ];
}

function padCell(
    source: string,
    width: number,
    alignment: PandocTableAlignment,
    leftPadding: number
): string {
    const padding = width - getTextWidth(source);
    let left = leftPadding;
    if (alignment === 'right') {
        left = padding - 1;
    } else if (alignment === 'center') {
        left = Math.max(leftPadding, Math.floor(padding / 2));
    }
    return `${' '.repeat(left)}${source}${' '.repeat(padding - left)}`;
}
