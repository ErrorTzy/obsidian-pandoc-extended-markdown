/**
 * The part of Obsidian's editor which edits the cells of its own tables. It is
 * not public, so it is only used if everything needed is present; otherwise a
 * table shows its source to be edited.
 *
 * What Obsidian 1.12.7 does, in this order (the version which the E2E tests use
 * is in `wdio.conf.mts`):
 * - `host.editTableCell(table, cell)` sets `host.tableCell`, hides the content of
 *   the cell, focuses its editor, destroys the previous cell as below, and calls
 *   `table.setActiveDragHandles(cell)`.
 * - `host.destroyTableCell()` clears `host.tableCell`, and calls
 *   `table.unsetActiveDragHandles(cell)`, `cell.lockDimensions()`, and
 *   `table.rerenderCell(cell)`, all before it returns. Obsidian also calls it by
 *   itself, such as when another editor receives the focus.
 */
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { Editor, Menu, editorEditorField, editorInfoField } from 'obsidian';

/** The cells of Obsidian's own tables, and the nested editors in them. */
export const CELL_EDITOR = '.table-cell-wrapper';

/** The nested editor of a cell. */
export interface CellEditorComponent {
    cm: EditorView;
    editor: Editor & { newlineAndIndentContinueMarkdownList?: () => void };
    table: CellEditorTable;
    cell: CellEditorCell;
}

/** What the nested editor expects of the cell which it replaces. */
export interface CellEditorCell {
    readonly el: HTMLElement;
    readonly contentEl: HTMLElement;
    readonly row: number;
    readonly col: number;
    text: string;
    dirty: boolean;
    lockDimensions(): void;
    scrollIntoView(): void;
    getAbsoluteOffsets(): { start: number; end: number; textStart: number; textEnd: number };
}

export type CellSelection = (view: EditorView) => EditorSelection;

/** What the nested editor, and Obsidian's table commands, expect of a table. */
export interface CellEditorTable {
    readonly containerEl: HTMLElement;
    /** Obsidian requires this name. It is neither the editor of a cell nor the one of the source. */
    readonly editor: CellEditorHost;
    readonly rows: CellEditorCell[][];
    readonly alignments: unknown[];
    readonly selectedCells: CellEditorCell[];
    readonly selectionAnchor: null;
    readonly selectionHead: null;
    dispatchUpdate(component: CellEditorComponent, transaction: Transaction): void;
    trimCell(cell: CellEditorCell): void;
    rerenderCell(cell: CellEditorCell): void;
    setActiveDragHandles(cell: CellEditorCell): void;
    unsetActiveDragHandles(cell: CellEditorCell): void;
    getCellAt(row: number, col: number): CellEditorCell | null;
    getCellAbove(cell: CellEditorCell): CellEditorCell | null;
    getCellBelow(cell: CellEditorCell): CellEditorCell | null;
    getNextCell(cell: CellEditorCell, side: 'start' | 'end'): CellEditorCell | null;
    placeCursorInCell(cell: CellEditorCell, place: 'start' | 'end' | 'last-line'): void;
    placeCursorAround(side: 'before' | 'after'): void;
    setCellFocus(row: number, col: number, select?: CellSelection): void;
    selectCells(anchor: CellEditorCell, head: CellEditorCell): void;
    deselectCells(): void;
    getSelectionBounds(): null;
    deleteSelection(): void;
    copySelection(): boolean;
    pasteSelection(): boolean;
    containsRange(from: number, to: number): boolean;
    containsSelection(): boolean;
    onContextMenu(cell: CellEditorCell, menu: Menu): void;
    insertRow(index: number, col: number, duplicate?: boolean): void;
    removeRow(): void;
    moveRow(): void;
    insertColumn(): void;
    removeColumn(): void;
    moveColumn(): void;
    setAlignment(): void;
}

export interface CellEditorHost {
    cm: EditorView;
    tableCell: CellEditorComponent | null;
    editTableCell: (
        this: CellEditorHost,
        table: CellEditorTable,
        cell: CellEditorCell
    ) => CellEditorComponent;
    destroyTableCell(): void;
}

/** Obsidian's editor component for the main editor of a note, if it can edit cells. */
export function getCellEditorHost(state: EditorState): CellEditorHost | null {
    const editor = state.field(editorInfoField, false)?.editor as
        (Editor & { editorComponent?: Partial<CellEditorHost> }) | undefined;
    const host = editor?.editorComponent;
    return host && host.cm && host.cm === getEditorView(state) &&
        typeof host.editTableCell === 'function' && typeof host.destroyTableCell === 'function'
        ? host as CellEditorHost
        : null;
}

/** Open the editor of a cell, which closes the one of any other cell. */
export function openCellEditor(host: CellEditorHost, table: CellEditorTable, cell: CellEditorCell): CellEditorComponent {
    return host.editTableCell(table, cell);
}

/** Close the editor of a cell, unless Obsidian has done so already. */
export function closeCellEditor(host: CellEditorHost, component: CellEditorComponent): void {
    if (isCellEditorOpen(host, component)) {
        host.destroyTableCell();
    }
}

export function isCellEditorOpen({ tableCell }: CellEditorHost, component: CellEditorComponent): boolean {
    return tableCell === component;
}

/** Get the view in which a cell is edited, if it is. */
export function getViewOfCell({ tableCell }: CellEditorHost, cell: CellEditorCell): EditorView | null {
    return tableCell?.cell === cell ? tableCell.cm : null;
}

/** Stands in for the editor of a cell which is not displayed. */
const HIDDEN_CELL_EDITOR = {
    editor: { cm: { focus: (): void => {}, dispatch: (): void => {} } }
} as unknown as CellEditorComponent;

/**
 * Obsidian also reads a pipe table which this plugin displays, and would open a
 * cell of its own hidden table as soon as the cursor is in it. Ignore that until
 * the returned function is called.
 */
export function reserveCellEditor(host: CellEditorHost): () => void {
    const original = Object.getOwnPropertyDescriptor(host, 'editTableCell');
    const { editTableCell } = host;
    host.editTableCell = (table, cell) => table.containerEl.isConnected
        ? editTableCell.call(host, table, cell) as CellEditorComponent
        : HIDDEN_CELL_EDITOR;
    return () => {
        if (original) {
            Object.defineProperty(host, 'editTableCell', original);
        } else {
            delete (host as Partial<CellEditorHost>).editTableCell;
        }
    };
}

/** Change the main editor without Obsidian taking that for a change of one of its own tables. */
export function runWithoutCellEditor(host: CellEditorHost | undefined, run: () => void): void {
    if (!host) {
        run();
        return;
    }
    const { tableCell } = host;
    host.tableCell = null;
    try {
        run();
    } finally {
        host.tableCell = tableCell;
    }
}

/** Open the menu of the edited cell, where the main editor would open its own one. */
export function openCellMenu(host: CellEditorHost | null, event: MouseEvent): void {
    if (host?.tableCell) {
        event.preventDefault();
        event.stopPropagation();
        host.tableCell.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', event));
    }
}

/** Whether this is the state of a nested editor, for a cell of any table. */
export function isCellEditor(state: EditorState): boolean {
    return !!getEditorView(state)?.dom?.closest(CELL_EDITOR);
}

export function isInCellEditor(target: EventTarget | null): boolean {
    return !!(target as Element | null)?.closest?.(CELL_EDITOR);
}

export function getEditorView(state: EditorState): EditorView | null {
    return state.field(editorEditorField, false) ?? null;
}
