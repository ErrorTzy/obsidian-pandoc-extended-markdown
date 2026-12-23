import { createPandocTableCell } from './types';
import type { PandocTableCell } from './types';

/**
 * Lay out the rows of a head, body, or foot as Pandoc's table builder does: a
 * cell cannot span into another section, and every row fills the table width.
 */
export function normalizeTableSection(
    rows: PandocTableCell[][],
    columnCount: number
): PandocTableCell[][] {
    let occupied: number[] = Array.from({ length: columnCount }, () => 0);
    return rows.map((row, rowIndex) => {
        const remainingRows = rows.length - rowIndex;
        const placed = placeRow(row, occupied, remainingRows);
        occupied = placed.occupied;
        return placed.cells;
    });
}

function placeRow(
    row: PandocTableCell[],
    occupied: number[],
    remainingRows: number
): { cells: PandocTableCell[]; occupied: number[] } {
    const cells: PandocTableCell[] = [];
    const nextOccupied = occupied.map(rowsLeft => Math.max(rowsLeft - 1, 0));
    let column = 0;
    let cellIndex = 0;
    while (column < occupied.length) {
        if (occupied[column] > 0) {
            column++;
            continue;
        }
        const cell = row[cellIndex] ?? createPandocTableCell();
        cellIndex++;
        const rowSpan = Math.min(cell.rowSpan, remainingRows);
        let colSpan = 0;
        while (colSpan < cell.colSpan && occupied[column + colSpan] === 0) {
            nextOccupied[column + colSpan] = rowSpan - 1;
            colSpan++;
        }
        cells.push({ ...cell, rowSpan, colSpan });
        column += colSpan;
    }
    return { cells, occupied: nextOccupied };
}
