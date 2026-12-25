import type { CellEditorHost } from '../../../../src/live-preview/tables/cellEditorHost';
import type { EditableTableActions } from '../../../../src/live-preview/tables/editableTable';

import { Text } from '@codemirror/state';
import { EditableTable } from '../../../../src/live-preview/tables/editableTable';
import { TableRenderContextFactory } from '../../../../src/live-preview/tables/tableRenderContext';
import { PandocTableView } from '../../../../src/live-preview/tables/tableView';
import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';

function createEditableTable(...lines: string[]): EditableTable {
    const options = createTableOptions(DEFAULT_SETTINGS);
    const document = parseTableDocument(lines, options);
    const [located] = document.tables;
    const context = new TableRenderContextFactory(
        Text.of(lines), lines, document, options, DEFAULT_SETTINGS, undefined, 'note.md'
    ).create(located, lines.join('\n'));
    const view = new PandocTableView({ located, sourceLines: lines, context }, {
        editCell: jest.fn(), openCellMenu: jest.fn(), editSource: null, requestMeasure: jest.fn()
    });
    return new EditableTable(view, {} as CellEditorHost, {} as EditableTableActions);
}

describe('EditableTable', () => {
    // The first column spans both rows, and the last row has one cell.
    const table = createEditableTable(
        '+---+---+---+',
        '| a | b | c |',
        '|   +---+---+',
        '|   | d | e |',
        '+---+---+---+',
        '| f         |',
        '+-----------+',
        '',
        ': Caption'
    );
    const getIndexes = (row: number): unknown[] => table.rows[row].map(({ index }) => index);

    it('has a cell in every place which it spans', () => {
        expect([0, 1, 2].map(getIndexes)).toEqual([[0, 1, 2], [0, 3, 4], [5, 5, 5]]);
    });

    it('moves through the caption and the cells in reading order', () => {
        const order: unknown[] = [];
        for (let cell = table.getFirstCell(); cell; cell = table.getNextCell(cell, 'end')!) {
            order.push(cell.index);
        }

        expect(order).toEqual(['caption', 0, 1, 2, 3, 4, 5]);
        expect(table.getNextCell(table.getFirstCell(), 'start')).toBeNull();
        expect(table.getNextCell(table.getCell(3)!, 'start')?.index).toBe(2);
    });

    it('moves over all rows of a cell', () => {
        const spanning = table.getCell(0)!;

        expect(table.getCellBelow(spanning)?.index).toBe(5);
        expect(table.getCellAbove(spanning)?.index).toBe('caption');
        expect(table.getCellAbove(table.getCell(3)!)?.index).toBe(1);
        expect(table.getCellBelow(table.getCell(5)!)).toBeNull();
    });

    it('enters the last row at its start', () => {
        expect(table.getLastRowStart().index).toBe(5);
    });
});
