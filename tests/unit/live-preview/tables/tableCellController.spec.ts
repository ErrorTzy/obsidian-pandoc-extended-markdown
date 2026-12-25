import type { MarkdownFileInfo } from 'obsidian';
import type { CellEditorComponent, CellEditorHost } from '../../../../src/live-preview/tables/cellEditorHost';
import type { TableCellController } from '../../../../src/live-preview/tables/tableCellController';
import type { TableCellIndex } from '../../../../src/shared/tables/editing/tableEditor';

import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { editorEditorField, editorInfoField, editorLivePreviewField } from 'obsidian';
import { tableCellController } from '../../../../src/live-preview/tables/tableCellController';
import { pandocTableExtension } from '../../../../src/live-preview/tables/tableExtension';
import { findTableAtLine } from '../../../../src/live-preview/tables/tableModel';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';

/** Opens and closes cells in the order which `cellEditorHost.ts` describes. */
class FakeHost implements CellEditorHost {
    tableCell: CellEditorComponent | null = null;

    constructor(readonly cm: EditorView) {}

    editTableCell: CellEditorHost['editTableCell'] = (table, cell) => {
        const previous = this.tableCell;
        const cm: EditorView = new EditorView({
            parent: cell.el,
            dispatchTransactions: transactions => {
                cm.update(transactions);
                transactions.forEach(transaction => table.dispatchUpdate(component, transaction));
            }
        });
        const component = { cm, editor: {} as CellEditorComponent['editor'], table, cell };
        this.tableCell = component;
        cell.contentEl.hidden = true;
        this.remove(previous);
        table.setActiveDragHandles(cell);
        return component;
    };

    destroyTableCell(): void {
        const { tableCell } = this;
        this.tableCell = null;
        this.remove(tableCell);
    }

    private remove(component: CellEditorComponent | null): void {
        if (component) {
            const { cell, cm, table } = component;
            table.unsetActiveDragHandles(cell);
            cell.lockDimensions();
            cm.destroy();
            table.rerenderCell(cell);
        }
    }
}

const TABLE = [
    '+-----+-----+',
    '| a   | b   |',
    '+-----+-----+',
    '| c   | d   |',
    '+-----+-----+'
];
const atStart = (): EditorSelection => EditorSelection.single(0);

describe('TableCellController', () => {
    let view: EditorView;
    let host: FakeHost;
    let controller: TableCellController;

    /** Open a note with a table on its third line. */
    const open = (hasHost = true): void => {
        view = new EditorView({ parent: document.body });
        host = new FakeHost(view);
        const info = { editor: hasHost ? { editorComponent: host } : {} };
        view.setState(EditorState.create({
            doc: ['Text', '', ...TABLE].join('\n'),
            extensions: [
                editorEditorField.init(() => view),
                editorLivePreviewField.init(() => true),
                editorInfoField.init(() => info as unknown as MarkdownFileInfo),
                pandocTableExtension(() => DEFAULT_SETTINGS)
            ]
        }));
        controller = view.plugin(tableCellController)!;
    };
    const getTable = () => findTableAtLine(view.state, 3)!;
    const openCell = (index: TableCellIndex): void => controller.openCellOrSource(getTable(), index, atStart);
    const type = (text: string): void => host.tableCell!.cm.dispatch({ changes: { from: 0, insert: text } });
    const getLines = (): string[] => view.state.doc.toJSON().slice(2);
    const getCellText = (): string | undefined => host.tableCell?.cm.state.doc.toString();

    beforeAll(() => {
        // There is no layout in the test environment.
        Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
        Element.prototype.scrollBy = () => undefined;
    });

    beforeEach(() => jest.useFakeTimers());

    afterEach(() => {
        view.destroy();
        document.body.replaceChildren();
        jest.useRealTimers();
    });

    it('writes the text of a cell into the source, and keeps the cell open', () => {
        open();
        openCell(1);
        expect(getCellText()).toBe('b');

        type('long ');
        type('very ');
        expect(getLines()).toEqual([
            '+-----+------+',
            '| a   | very |',
            '|     | long |',
            '|     | b    |',
            '+-----+------+',
            '| c   | d    |',
            '+-----+------+'
        ]);
        expect(getCellText()).toBe('very long b');
    });

    it('opens another cell of the same table', () => {
        open();
        openCell(0);
        openCell(3);
        expect(getCellText()).toBe('d');
        expect(document.querySelectorAll('.pem-table-widget .cm-editor')).toHaveLength(1);
        type('x');
        expect(getLines()[3]).toBe('| c   | xd  |');
    });

    it('enters a table at its first cell', () => {
        open();
        expect(controller.enterTable(getTable(), 'start')).toBe(true);
        expect(getCellText()).toBe('a');
    });

    it('moves down, and adds a row after the last one', () => {
        open();
        openCell(1);
        controller.enterNextRow();
        expect(getCellText()).toBe('d');

        controller.enterNextRow();
        expect(getLines()).toHaveLength(TABLE.length + 2);
        expect(getCellText()).toBe('');
        type('e');
        expect(getLines()[5]).toBe('|     | e   |');
    });

    it('leaves the table before its first cell', () => {
        open();
        openCell(0);
        controller.enterNextCell('start');
        expect(host.tableCell).toBeNull();
        expect(view.state.selection.main.head).toBe('Text\n'.length);
    });

    it('follows changes to the source which do not come from the cell', () => {
        open();
        openCell(0);
        const from = view.state.doc.toString().indexOf('a   |');
        view.dispatch({
            changes: { from, to: from + 2, insert: 'xy' }, selection: { anchor: from }, userEvent: 'undo'
        });
        expect(getCellText()).toBe('xy');
    });

    it('forgets a cell which Obsidian closes', () => {
        open();
        openCell(0);
        expect(controller.getActiveTable()).not.toBeNull();
        host.destroyTableCell();
        expect(controller.getActiveTable()).toBeNull();
    });

    it('shows the source if Obsidian cannot edit cells', () => {
        open(false);
        expect(controller.enterTable(getTable(), 'start')).toBe(false);
        expect(controller.canShowSourceOfCursor()).toBe(false);

        openCell(3);
        const { head } = view.state.selection.main;
        expect(view.state.sliceDoc(head, head + 1)).toBe('d');
        expect(getTable().showsSource).toBe(true);
    });
});
