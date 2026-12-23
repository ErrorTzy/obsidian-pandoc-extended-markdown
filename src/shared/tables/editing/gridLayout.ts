/** Rewrites grid tables: borders are extended in place, and cell text is redrawn. */
import type { PandocTable, PandocTableCell } from '../types';

import { createCharacterGrid, getCellLines } from '../gridTrace';
import type { TracedCell } from '../gridTrace';
import { getTextWidth } from '../textWidth';
import { getPandocTableCells } from '../types';

type CharacterGrid = ReturnType<typeof createCharacterGrid>;

/** A cell with the position of its borders and its unpadded lines. */
interface GridCell extends TracedCell {
    content: string[];
}

interface GridLayout {
    grid: CharacterGrid;
    cells: GridCell[];
    indent: number;
}

/** Width at which the text of a grid table cell wraps. */
export function getGridCellWidth({ area, source }: PandocTableCell): number {
    return area
        ? Math.max(area.right - area.left - 2, ...source.split('\n').map(getTextWidth))
        : Infinity;
}

export function writeGridCell(
    lines: readonly string[],
    table: PandocTable,
    cell: PandocTableCell,
    source: string[]
): string[] | null {
    const layout = readLayout(lines, table);
    const index = getPandocTableCells(table).filter(({ area }) => area).indexOf(cell);
    if (index === -1) {
        return null;
    }
    const target = layout.cells[index];
    const oldHeight = target.content.length;
    const oldWidth = getContentWidth(target);
    target.content = source.map(line => line && ` ${line}`);
    const width = getContentWidth(target);
    const room = target.right - target.left - 1;
    // Leave a space before the border, unless the cell already had text there.
    if (width > Math.max(room - 1, oldWidth)) {
        addColumns(layout, target.right, width + 1 - room);
    }
    const missingRows = source.length - (target.bottom - target.top - 1);
    if (missingRows > 0) {
        addRows(layout, target.bottom, missingRows);
    } else {
        removeRows(layout, target.bottom, oldHeight - source.length);
    }
    return replaceGrid(lines, table, layout);
}

function getContentWidth({ content }: GridCell): number {
    return Math.max(0, ...content.map(getTextWidth));
}

/** Insert an empty row below a row of the table. */
export function insertGridRow(
    lines: readonly string[],
    table: PandocTable,
    rowIndex: number
): string[] | null {
    const areas = [...table.head, ...table.body][rowIndex]?.map(cell => cell.area);
    if (!areas || areas.some(area => !area)) {
        return null;
    }
    const layout = readLayout(lines, table);
    const { grid, cells } = layout;
    const border = Math.min(...areas.map(area => area?.bottom ?? 0)) + 1 - table.gridStartLine;
    const isCrossed = cells.some(({ top, bottom }) => top < border && border < bottom);
    if (isCrossed) {
        return null;
    }

    const corners = new Set(cells.flatMap(({ left, right }) => [left, right]));
    const drawLine = (corner: string, fill: string): CharacterGrid[number] =>
        grid[0].map((_, column) => corners.has(column) ? corner : fill);
    corners.forEach(column => {
        grid[border][column] = '+';
    });
    const added = [drawLine('|', ' '), drawLine('+', '-')];
    const isHeaderBorder = rowIndex === table.head.length - 1;
    const startsFoot = grid[border].includes('=') && !isHeaderBorder;
    grid.splice(startsFoot ? border : border + 1, 0, ...(startsFoot ? added.reverse() : added));
    return replaceGrid(lines, table, { ...layout, cells: [] });
}

function readLayout(lines: readonly string[], table: PandocTable): GridLayout {
    const indent = lines[table.gridStartLine].indexOf('+');
    const grid = createCharacterGrid(lines
        .slice(table.gridStartLine, table.gridEndLine + 1)
        .map(line => line.slice(indent).trimEnd()));
    const cells = getPandocTableCells(table).flatMap(({ area }): GridCell[] => {
        if (!area) {
            return [];
        }
        const bounds = {
            top: area.top - table.gridStartLine - 1,
            bottom: area.bottom - table.gridStartLine + 1,
            left: area.left - indent - 1,
            right: area.right - indent
        };
        const content = getCellLines(grid, bounds).map(line => line.trimEnd());
        while (content.length > 0 && content[content.length - 1] === '') {
            content.pop();
        }
        return [{ ...bounds, content }];
    });
    return { grid, cells, indent };
}

/** Widen the cells to the left of a border. */
function addColumns({ grid, cells }: GridLayout, border: number, count: number): void {
    cells.forEach(cell => clearCell(grid, cell));
    grid.forEach(row => {
        // Alignment colons stay next to the border.
        const position = row[border - 1] === ':' ? border - 1 : border;
        const neighbor = row[position - 1];
        const isBorder = neighbor === '-' || neighbor === '=' || neighbor === '+';
        const line = row.includes('=') ? '=' : '-';
        const filler = neighbor === null ? null : isBorder ? line : ' ';
        row.splice(position, 0, ...Array.from({ length: count }, () => filler));
    });
    cells.forEach(cell => {
        cell.left += cell.left >= border ? count : 0;
        cell.right += cell.right >= border ? count : 0;
    });
}

/** Extend the cells above a border, and those which span across it. */
function addRows({ grid, cells }: GridLayout, border: number, count: number): void {
    cells.forEach(cell => clearCell(grid, cell));
    const row: CharacterGrid[number] = grid[border].map(() => ' ');
    cells.filter(({ top, bottom }) => top < border && border <= bottom)
        .forEach(({ left, right }) => {
            row[left] = '|';
            row[right] = '|';
        });
    grid.splice(border, 0, ...Array.from({ length: count }, () => [...row]));
    moveBorders(cells, border, count);
}

/** Remove blank lines above a border, unless another cell needs them. */
function removeRows({ grid, cells }: GridLayout, border: number, limit: number): void {
    const previousBorder = Math.max(...cells
        .flatMap(({ top, bottom }) => [top, bottom])
        .filter(row => row < border));
    const spare = cells
        .filter(({ top, bottom }) => top < border && border <= bottom)
        .map(({ top, bottom, content }) => bottom - top - 1 - Math.max(1, content.length));
    const count = Math.max(0, Math.min(limit, border - previousBorder - 2, ...spare));
    if (count > 0) {
        cells.forEach(cell => clearCell(grid, cell));
        grid.splice(border - count, count);
        moveBorders(cells, border, -count);
    }
}

function moveBorders(cells: GridCell[], border: number, count: number): void {
    cells.forEach(cell => {
        cell.top += cell.top >= border ? count : 0;
        cell.bottom += cell.bottom >= border ? count : 0;
    });
}

function clearCell(grid: CharacterGrid, { top, left, bottom, right }: GridCell): void {
    for (let row = top + 1; row < bottom; row++) {
        for (let column = left + 1; column < right; column++) {
            grid[row][column] = ' ';
        }
    }
}

function replaceGrid(
    lines: readonly string[],
    table: PandocTable,
    { grid, cells, indent }: GridLayout
): string[] {
    cells.forEach(cell => {
        clearCell(grid, cell);
        cell.content.forEach((line, index) => {
            createCharacterGrid([line])[0].forEach((character, column) => {
                grid[cell.top + 1 + index][cell.left + 1 + column] = character;
            });
        });
    });
    return [
        ...lines.slice(0, table.gridStartLine),
        ...grid.map(row =>
            `${' '.repeat(indent)}${row.map(character => character ?? ' ').join('')}`.trimEnd()),
        ...lines.slice(table.gridEndLine + 1)
    ];
}
