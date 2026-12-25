import { EditorSelection, Transaction } from '@codemirror/state';
import { Menu } from 'obsidian';

import type { TableCellIndex } from '../../shared/tables/editing/tableEditor';
import type {
    CellEditorCell,
    CellEditorComponent,
    CellEditorHost,
    CellEditorTable,
    CellSelection
} from './cellEditorHost';
import type { TableCellView } from './tableCellView';
import type { PandocTableView } from './tableView';

import { getPandocTableCells } from '../../shared/tables/types';
import { getViewOfCell } from './cellEditorHost';

/** The caption is displayed above the first row, so the cursor passes it on its way. */
const CAPTION_ROW = -1;

/** Edits which the cells of a table ask for. */
export interface EditableTableActions {
    receiveCellUpdate(component: CellEditorComponent, transaction: Transaction): void;
    openCell(cell: EditableCell, select: CellSelection): void;
    leaveTable(side: 'before' | 'after'): void;
    insertRow(index: number, column: number): void;
    refuseCommand(): void;
    addMenuItems(menu: Menu, cell: EditableCell): void;
    containsRange(from: number, to: number): boolean;
    finishCell(): void;
}

/** Presents a cell of a Pandoc table as a cell of Obsidian's table editor. */
export class EditableCell implements CellEditorCell {
    text = '';
    dirty = false;

    constructor(
        readonly index: TableCellIndex,
        readonly view: TableCellView,
        private readonly table: EditableTable,
        readonly topRow: number,
        /** The bottom row of a cell which spans rows, so that moving down leaves it. */
        readonly row: number,
        readonly col: number
    ) {}

    get el(): HTMLElement {
        return this.view.element;
    }

    get contentEl(): HTMLElement {
        return this.view.contentElement;
    }

    lockDimensions(): void {
        this.view.lockDimensions();
    }

    /** Obsidian redirects changes in this range, but does not know how to map them. */
    getAbsoluteOffsets(): ReturnType<CellEditorCell['getAbsoluteOffsets']> {
        return { start: Infinity, end: -Infinity, textStart: Infinity, textEnd: -Infinity };
    }

    /** Scroll the cell into view, or its cursor if the cell is larger than the view. */
    scrollIntoView(): void {
        const { containerEl, editor } = this.table;
        const cursorView = getViewOfCell(editor, this);
        const scrollIn = (container: HTMLElement): void => {
            const outer = container.getBoundingClientRect();
            const cell = this.el.getBoundingClientRect();
            const cursor = cursorView?.coordsAtPos(cursorView.state.selection.main.head);
            const x = cell.width > outer.width && cursor ? cursor : cell;
            const y = cell.height > outer.height && cursor ? cursor : cell;
            container.scrollBy(
                getScrollDistance(x.left, x.right, outer.left, outer.right),
                getScrollDistance(y.top, y.bottom, outer.top, outer.bottom)
            );
        };
        scrollIn(containerEl);
        scrollIn(editor.cm.scrollDOM);
    }
}

function getScrollDistance(start: number, end: number, outerStart: number, outerEnd: number): number {
    if (start < outerStart) {
        return start - outerStart;
    }
    return end > outerEnd ? end - outerEnd : 0;
}

/**
 * Presents a rendered Pandoc table as a table of Obsidian's table editor, which
 * then moves between its cells. Changes are left to the owner of the table.
 */
export class EditableTable implements CellEditorTable {
    readonly selectedCells: CellEditorCell[] = [];
    readonly selectionAnchor = null;
    readonly selectionHead = null;
    readonly alignments: unknown[];
    /** A cell appears in every place which it spans. */
    readonly rows: EditableCell[][];
    private readonly caption: EditableCell | null;
    /** The caption and the cells in reading order. */
    private readonly order: EditableCell[] = [];

    constructor(
        readonly view: PandocTableView,
        readonly editor: CellEditorHost,
        private readonly actions: EditableTableActions
    ) {
        const { table } = view.content.located;
        this.alignments = table.columns.map(({ alignment }) => alignment);
        this.caption = view.caption &&
            new EditableCell('caption', view.caption, this, CAPTION_ROW, CAPTION_ROW, 0);
        this.rows = this.createRows();
        this.order = [
            ...this.caption ? [this.caption] : [],
            ...Array.from(new Set(this.rows.flat()))
        ].sort((left, right) => left.topRow - right.topRow || left.col - right.col);
    }

    get containerEl(): HTMLElement {
        return this.view.element;
    }

    getCell(index: TableCellIndex): EditableCell | null {
        return this.order.find(cell => cell.index === index) ?? null;
    }

    getFirstCell(): EditableCell {
        return this.order[0];
    }

    getLastRowStart(): EditableCell {
        return this.rows[this.rows.length - 1][0];
    }

    dispatchUpdate(component: CellEditorComponent, transaction: Transaction): void {
        this.actions.receiveCellUpdate(component, transaction);
    }

    /** Surrounding space never reaches the source. */
    trimCell(): void {}

    /** The only call once the editor of a cell is in place, as there are no handles to show. */
    setActiveDragHandles(cell: EditableCell): void {
        cell.view.startEditing();
    }

    unsetActiveDragHandles(): void {}

    /** Called once the nested editor has been removed. */
    rerenderCell(cell: EditableCell): void {
        cell.view.finishEditing();
        this.actions.finishCell();
    }

    getCellAt(row: number, col: number): EditableCell | null {
        return row === CAPTION_ROW ? this.caption : this.rows[row]?.[col] ?? null;
    }

    getCellAbove(cell: EditableCell): EditableCell | null {
        return cell === this.caption ? null : this.getCellAt(cell.topRow - 1, cell.col);
    }

    getCellBelow(cell: EditableCell): EditableCell | null {
        return this.getCellAt(cell.row + 1, cell.col);
    }

    getNextCell(cell: EditableCell, side: 'start' | 'end'): EditableCell | null {
        return this.order[this.order.indexOf(cell) + (side === 'end' ? 1 : -1)] ?? null;
    }

    placeCursorInCell(cell: EditableCell, place: 'start' | 'end' | 'last-line'): void {
        this.actions.openCell(cell, view => {
            const { length } = view.state.doc;
            const end = EditorSelection.cursor(length);
            if (place === 'last-line') {
                return EditorSelection.single(view.moveToLineBoundary(end, false, true).from);
            }
            return EditorSelection.single(place === 'end' ? length : 0);
        });
    }

    placeCursorAround(side: 'before' | 'after'): void {
        this.actions.leaveTable(side);
    }

    setCellFocus(row: number, col: number, select?: CellSelection): void {
        const cell = this.getCellAt(row, col);
        if (cell) {
            this.actions.openCell(cell, select ?? (() => EditorSelection.single(0)));
        }
    }

    insertRow(index: number, col: number, duplicate = false): void {
        if (duplicate) {
            this.actions.refuseCommand();
        } else {
            this.actions.insertRow(index, col);
        }
    }

    onContextMenu(cell: EditableCell, menu: Menu): void {
        this.actions.addMenuItems(menu, cell);
    }

    containsRange(from: number, to: number): boolean {
        return this.actions.containsRange(from, to);
    }

    /** Obsidian would leave the table after an undo; the owner decides that itself. */
    containsSelection(): boolean {
        return true;
    }

    selectCells(): void {}
    deselectCells(): void {}
    deleteSelection(): void {}

    getSelectionBounds(): null {
        return null;
    }

    copySelection(): boolean {
        return false;
    }

    pasteSelection(): boolean {
        return false;
    }

    removeRow(): void {
        this.actions.refuseCommand();
    }

    moveRow(): void {
        this.actions.refuseCommand();
    }

    insertColumn(): void {
        this.actions.refuseCommand();
    }

    removeColumn(): void {
        this.actions.refuseCommand();
    }

    moveColumn(): void {
        this.actions.refuseCommand();
    }

    setAlignment(): void {
        this.actions.refuseCommand();
    }

    /** Give every place in the grid the cell which covers it. */
    private createRows(): EditableCell[][] {
        const { table } = this.view.content.located;
        const sourceRows = [...table.head, ...table.body, ...table.foot];
        const rows: EditableCell[][] = sourceRows.map(() => []);
        const cells = getPandocTableCells(table);
        sourceRows.forEach((sourceRow, top) => {
            let col = 0;
            sourceRow.forEach(cell => {
                while (rows[top][col]) {
                    col++;
                }
                const index = cells.indexOf(cell);
                const bottom = Math.min(top + cell.rowSpan, rows.length) - 1;
                const editable =
                    new EditableCell(index, this.view.cells[index], this, top, bottom, col);
                for (let row = top; row <= bottom; row++) {
                    for (let span = 0; span < cell.colSpan; span++) {
                        rows[row][col + span] = editable;
                    }
                }
            });
        });
        return rows;
    }
}
