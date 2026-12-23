import type { PandocTableArea, PandocTablePosition } from '../types';
import type { TableCellText } from './cellText';
import type { PandocTableEditor, TableCellIndex } from './tableEditor';

import { getTextWidth } from '../textWidth';

/** Outweighs any distance between columns. */
const LINE_DISTANCE = 100_000;

export interface TableCellLocation {
    index: TableCellIndex;
    /** Offset in the edited text of the cell. */
    offset: number;
}

/** Find the cell at a position, or the nearest one if it is on a border. */
export function locateCell(
    editor: PandocTableEditor,
    position: PandocTablePosition
): TableCellLocation | null {
    const { cells, lines, table } = editor;
    const { caption } = table;
    let nearest: TableCellIndex | null = null;
    let nearestDistance = Infinity;
    const compare = (index: TableCellIndex, area: PandocTableArea, column: number): void => {
        const distance = getRangeDistance(position.line, area.top, area.bottom) * LINE_DISTANCE +
            getRangeDistance(column, area.left, area.right);
        if (distance < nearestDistance) {
            nearest = index;
            nearestDistance = distance;
        }
    };

    if (caption?.source) {
        const { startLine, endLine } = caption;
        compare('caption', { top: startLine, bottom: endLine, left: 0, right: Infinity }, 0);
    }
    const column = table.kind === 'pipe'
        ? position.column
        : getTextWidth((lines[position.line] ?? '').slice(0, position.column));
    cells.forEach((cell, index) => {
        if (cell.area) {
            compare(index, cell.area, column);
        }
    });
    const text = nearest === null ? null : editor.read(nearest);
    return nearest === null || !text
        ? null
        : { index: nearest, offset: getNearestOffset(text, position) };
}

function getRangeDistance(value: number, start: number, end: number): number {
    return Math.max(start - value, value - end, 0);
}

/** Offset of the last piece of text which starts at or before a position. */
function getNearestOffset(
    { spans }: TableCellText,
    { line, column }: PandocTablePosition
): number {
    const span = [...spans].reverse().find(({ position }) =>
        position.line < line || (position.line === line && position.column <= column));
    if (!span) {
        return 0;
    }
    return span.offset + (span.position.line === line
        ? Math.min(span.length, column - span.position.column)
        : span.length);
}
