/**
 * Traces the cells of a grid table. This follows the algorithm of the
 * `gridtables` library used by Pandoc, so that spanning, misaligned, and
 * incomplete tables resolve to the same cells.
 */
import { getCharacterWidth, getTextWidth } from './textWidth';

/** Single display column: text, `''` after a wide character, or null past the line end. */
type GridCharacter = string | null;
export type CharacterGrid = GridCharacter[][];

export interface TracedCell {
    top: number;
    left: number;
    bottom: number;
    right: number;
}

export interface GridTrace {
    cells: TracedCell[];
    rowSeparators: number[];
    columnSeparators: number[];
}

interface CellBounds {
    bottom: number;
    right: number;
    rows: number[];
    columns: number[];
}

interface Separators {
    rows: number[];
    columns: number[];
}

export function createCharacterGrid(lines: string[]): CharacterGrid {
    const width = lines.reduce((maximum, line) => Math.max(maximum, getTextWidth(line)), 0);
    return lines.map(line => {
        const characters: GridCharacter[] = [];
        let zeroWidthPrefix = '';
        for (const character of line) {
            const characterWidth = getCharacterWidth(character);
            if (characterWidth === 0) {
                zeroWidthPrefix += character;
                continue;
            }
            characters.push(zeroWidthPrefix + character);
            zeroWidthPrefix = '';
            if (characterWidth === 2) {
                characters.push('');
            }
        }
        if (zeroWidthPrefix) {
            characters.push(zeroWidthPrefix);
        }
        while (characters.length < width) {
            characters.push(null);
        }
        return characters.slice(0, width);
    });
}

/** Read the raw text lines enclosed by a traced cell. */
export function getCellLines(grid: CharacterGrid, cell: TracedCell): string[] {
    return grid
        .slice(cell.top + 1, cell.bottom)
        .map(row => row.slice(cell.left + 1, cell.right).map(value => value ?? '').join(''));
}

/** Trace every cell reachable from the top-left corner. */
export function traceGrid(grid: CharacterGrid): GridTrace {
    const tracer = new CellTracer(grid);
    const pending = new Map<string, { row: number; column: number }>();
    const cells = new Map<string, TracedCell>();
    const rows = new Set([0]);
    const columns = new Set([0]);
    const enqueue = (row: number, column: number): void => {
        pending.set(`${row}:${column}`, { row, column });
    };

    enqueue(0, 0);
    while (pending.size > 0) {
        const [key, corner] = takeFirstCorner(pending);
        pending.delete(key);
        const bounds = tracer.trace(corner.row, corner.column);
        if (!bounds) {
            continue;
        }
        bounds.rows.forEach(row => rows.add(row));
        bounds.columns.forEach(column => columns.add(column));
        cells.set(key, {
            top: corner.row,
            left: corner.column,
            bottom: bounds.bottom,
            right: bounds.right
        });
        enqueue(corner.row, bounds.right);
        enqueue(bounds.bottom, corner.column);
    }

    return {
        cells: Array.from(cells.values())
            .sort((left, right) => left.top - right.top || left.left - right.left),
        rowSeparators: Array.from(rows).sort((left, right) => left - right),
        columnSeparators: Array.from(columns).sort((left, right) => left - right)
    };
}

function takeFirstCorner(
    pending: Map<string, { row: number; column: number }>
): [string, { row: number; column: number }] {
    return Array.from(pending.entries()).reduce((first, candidate) =>
        candidate[1].row < first[1].row ||
        (candidate[1].row === first[1].row && candidate[1].column < first[1].column)
            ? candidate
            : first
    );
}

class CellTracer {
    private readonly lastRow: number;
    private readonly lastColumn: number;

    constructor(private readonly grid: CharacterGrid) {
        this.lastRow = grid.length - 1;
        this.lastColumn = (grid[0]?.length ?? 0) - 1;
    }

    /** Follow the top border right, trying each `+` as the cell's right corner. */
    trace(top: number, left: number): CellBounds | null {
        const columns: number[] = [];
        for (let column = left + 1; column <= this.lastColumn; column++) {
            const character = this.grid[top][column];
            if (character === '-') {
                continue;
            }
            if (character !== '+') {
                return null;
            }
            columns.push(column);
            const bounds = this.scanDown(top, left, column);
            if (bounds) {
                return { ...bounds, columns: [...columns, ...bounds.columns] };
            }
            if (!this.canContinueRight(top, column + 1)) {
                return this.traceLastCell(top, left, column + 1);
            }
        }
        return null;
    }

    private canContinueRight(top: number, column: number): boolean {
        for (let index = column; index <= this.lastColumn; index++) {
            const character = this.grid[top][index];
            if (character === '+') {
                return true;
            }
            if (character !== '-') {
                return false;
            }
        }
        return false;
    }

    private scanDown(top: number, left: number, right: number): CellBounds | null {
        const rows: number[] = [];
        for (let row = top + 1; row <= this.lastRow; row++) {
            const character = this.grid[row][right];
            if (character === '+') {
                rows.push(row);
                const closed = this.scanBottomAndLeft(top, left, row, right);
                if (closed) {
                    return {
                        bottom: row,
                        right,
                        rows: [...rows, ...closed.rows],
                        columns: closed.columns
                    };
                }
            } else if (character !== '|' && right !== this.lastColumn) {
                // Only the final column may have a ragged right border.
                return null;
            }
        }
        return null;
    }

    private scanBottomAndLeft(
        top: number,
        left: number,
        bottom: number,
        right: number
    ): Separators | null {
        if (this.grid[bottom][left] !== '+') {
            return null;
        }
        const columns: number[] = [];
        for (let column = right - 1; column > left; column--) {
            const character = this.grid[bottom][column];
            if (character === '+') {
                columns.push(column);
            } else if (character !== '-') {
                return null;
            }
        }
        const rows: number[] = [];
        for (let row = bottom - 1; row > top; row--) {
            const character = this.grid[row][left];
            if (character === '+') {
                rows.push(row);
            } else if (character !== '|') {
                return null;
            }
        }
        return { rows, columns };
    }

    /** Accept a final cell whose top border is shorter than other lines. */
    private traceLastCell(top: number, left: number, column: number): CellBounds | null {
        if (column > this.lastColumn || this.grid[top][column] !== null) {
            return null;
        }
        for (let row = top + 1; row <= this.lastRow; row++) {
            if (this.isClosingLine(row, left)) {
                return {
                    bottom: row,
                    right: this.lastColumn,
                    rows: [row],
                    columns: [this.lastColumn]
                };
            }
        }
        return null;
    }

    private isClosingLine(row: number, left: number): boolean {
        return this.grid[row][left] === '+' && this.grid[row]
            .slice(left + 1)
            .every(character => character === '+' || character === '-' || character === null);
    }
}
