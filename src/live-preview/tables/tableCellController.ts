/**
 * Edits single cells of rendered tables. Obsidian provides the editor of a cell;
 * this controller writes its text into the source of the table, and follows
 * changes to the source which come from elsewhere, such as undo.
 */
import { Annotation, EditorSelection, Transaction } from '@codemirror/state';
import { EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { Editor, Menu, Notice } from 'obsidian';

import type { TableCellText } from '../../shared/tables/editing/cellText';
import type { PandocTableEditor, TableCellIndex } from '../../shared/tables/editing/tableEditor';
import type { EditableTableActions } from './editableTable';
import type { CellEditorComponent, CellEditorHost, CellSelection } from './cellEditorHost';
import type { RenderedTable } from './tableModel';
import type { TableSourceEdit } from './tableSourceMap';

import { CSS_CLASSES, MESSAGES } from '../../core/constants';

import { getCellEditorHost, reserveCellEditor } from './cellEditorHost';
import { EditableCell, EditableTable } from './editableTable';
import {
    createCellEdit,
    createEditor,
    createSourceMap,
    getCellOffset,
    getMainSelection,
    locateSelection
} from './tableCellMapping';
import { cellEdit, findTableAtLine, renderedTables, showTableSource } from './tableModel';
import { PandocTableView } from './tableView';

/** Marks changes of a cell editor which only repeat what the source contains. */
const cellSynchronization = Annotation.define<boolean>();

interface ActiveCell {
    table: EditableTable;
    index: TableCellIndex;
    component: CellEditorComponent;
    /** Offset of the first line of the table. */
    from: number;
    /** The table when the cell was opened. Edits start from it, so its layout can return. */
    base: PandocTableEditor;
    /** The last text which fits into the table. */
    text: string;
    releaseHost: () => void;
}

/** Controllers of the main editor by the view of the cell which they opened. */
const controllers = new WeakMap<EditorView, TableCellController>();

export class TableCellController implements EditableTableActions {
    private active: ActiveCell | null = null;
    private isDispatching = false;
    private openTimer: number | null = null;

    constructor(private readonly view: EditorView) {}

    destroy(): void {
        if (this.openTimer !== null) {
            window.clearTimeout(this.openTimer);
        }
        this.close();
    }

    /** The view of the edited table, whose element is kept while it is out of sight. */
    getEditedView(table: { startLine: number }): PandocTableView | null {
        return this.active && this.getActiveTable()?.startLine === table.startLine
            ? this.active.table.view
            : null;
    }

    /** Whether a cell is being edited in the table which starts at an offset. */
    isEditing(from: number, transaction: Transaction): boolean {
        return this.active !== null &&
            transaction.changes.mapPos(this.active.from, -1) <= from &&
            from <= transaction.changes.mapPos(this.active.from, 1);
    }

    /** Edit a cell in place. The source is shown instead if that is not possible. */
    editCell(
        table: RenderedTable,
        index: TableCellIndex,
        select: CellSelection
    ): boolean {
        const host = getCellEditorHost(this.view.state);
        const tableView = this.findView(table);
        const base = createEditor(table);
        const text = base?.read(index);
        if (!host || !tableView || !base || !text || !base.write(index, `${text.text}x`)) {
            return false;
        }
        const editable = this.active?.table.view === tableView
            ? this.active.table
            : new EditableTable(tableView, host, this);
        const cell = editable.getCell(index);
        if (!cell) {
            return false;
        }

        if (this.active?.table !== editable || this.active.index !== index) {
            this.openEditor(host, editable, cell, base, text, table);
        }
        const { cm } = this.active!.component;
        cm.focus();
        cm.dispatch({ selection: select(cm) });
        cell.scrollIntoView();
        return true;
    }

    /** Enter a table from the keyboard. */
    enterTable(table: RenderedTable, side: 'start' | 'end'): boolean {
        const tableView = this.findView(table);
        const host = getCellEditorHost(this.view.state);
        if (!tableView || !host) {
            return false;
        }
        const editable = new EditableTable(tableView, host, this);
        const { index } = side === 'start' ? editable.getFirstCell() : editable.getLastRowStart();
        return this.editCell(table, index, view => side === 'start'
            ? EditorSelection.single(0)
            : EditorSelection.single(view.moveToLineBoundary(
                EditorSelection.cursor(view.state.doc.length), false, true).from));
    }

    /** Show the source of a table with the cursor or a selection in it. */
    showSource(table: RenderedTable, head: number, anchor = head): void {
        this.close();
        const selection = { anchor, head };
        this.view.dispatch({
            selection,
            effects: showTableSource.of(table.from),
            scrollIntoView: true
        });
        this.view.focus();
        if (table.located.table.kind === 'pipe') {
            // Obsidian only opens a cell of a table editor which is already displayed.
            this.view.dispatch({ selection });
        }
    }

    /** Show the source around the cell which is being edited. */
    showSourceOfCursor(): boolean {
        const { main } = this.view.state.selection;
        const line = this.view.state.doc.lineAt(main.head).number;
        const table = findTableAtLine(this.view.state, line);
        if (!table || table.showsSource) {
            return false;
        }
        this.showSource(table, main.head);
        return true;
    }

    canShowSourceOfCursor(): boolean {
        const { doc, selection } = this.view.state;
        const table = findTableAtLine(this.view.state, doc.lineAt(selection.main.head).number);
        return !!table && !table.showsSource && getCellEditorHost(this.view.state) !== null;
    }

    /** Follow the main editor. */
    receiveUpdate(update: ViewUpdate): void {
        const { active } = this;
        if (active) {
            active.from = update.changes.mapPos(active.from, 1);
            // The table also disappears without a change of its text, such as in source mode.
            const isOwn = this.getActiveTable() !== null && update.transactions.every(transaction =>
                transaction.annotation(cellEdit) || (!transaction.docChanged &&
                    transaction.newSelection.eq(transaction.startState.selection)));
            if (!isOwn) {
                this.synchronize(active);
            }
        }
        if (!this.active && (update.selectionSet || update.docChanged || update.focusChanged)) {
            this.scheduleOpening();
        }
    }

    /** Follow the editor of the active cell. */
    receiveCellUpdate(component: CellEditorComponent, transaction: Transaction): void {
        const { active } = this;
        if (!active || active.component !== component ||
            transaction.annotation(cellSynchronization)) {
            return;
        }
        const table = this.getActiveTable();
        if (!table) {
            this.close();
            return;
        }
        const text = transaction.newDoc.toString();
        const lines = transaction.docChanged && text !== active.text
            ? active.base.write(active.index, text)
            : table.located.contained.texts;
        if (!lines) {
            this.setCellText(active, active.text);
            new Notice(MESSAGES.TABLE_TEXT_REFUSED);
            return;
        }
        active.text = text;
        const edit = createSourceMap(this.view.state, table).createEdit(lines);
        this.dispatchEdit(edit, getMainSelection(
            transaction.newSelection,
            edit,
            createEditor(table, lines)?.read(active.index)
        ), transaction.annotation(Transaction.userEvent));
    }

    /**
     * Redirect a change of the main editor, such as a command which formats the
     * selection, to the active cell. Inserting it into the source directly could
     * misalign the columns of the table.
     */
    redirect(transaction: Transaction): boolean {
        const { active } = this;
        const table = this.getActiveTable();
        if (!active || !table || this.isDispatching || !transaction.docChanged ||
            transaction.annotation(cellEdit) || transaction.isUserEvent('set')) {
            return false;
        }
        const { cm } = active.component;
        const text = createEditor(table)?.read(active.index);
        const edit = text && createCellEdit(transaction, table, text, cm.state);
        if (!edit) {
            return false;
        }
        // The main editor is still computing its own update.
        window.setTimeout(() => {
            if (this.active === active) {
                cm.dispatch(edit);
            }
        });
        return true;
    }

    /** Move to the next row, or add one, as in Obsidian's tables. */
    enterNextRow(): void {
        const { active } = this;
        const cell = active?.table.getCell(active.index);
        if (!active || !cell) {
            return;
        }
        const below = active.table.getCellBelow(cell);
        if (below) {
            this.openCell(below, selectAll);
        } else {
            this.insertRow(cell.row + 1, cell.col);
        }
    }

    /** Move to the next cell in reading order, or add a row after the last one. */
    enterNextCell(side: 'start' | 'end'): void {
        const { active } = this;
        const cell = active?.table.getCell(active.index);
        if (!active || !cell) {
            return;
        }
        const next = active.table.getNextCell(cell, side);
        if (next) {
            this.openCell(next, selectAll);
        } else if (side === 'end') {
            this.insertRow(active.table.rows.length, 0);
        } else {
            this.leaveTable('before');
        }
    }

    /** Whether lines of the active cell are its own, rather than wrapped by the table. */
    hasBlockContent(): boolean {
        const { active } = this;
        return active !== null && active.index !== 'caption' && active.base.table.kind === 'grid';
    }

    continueBlock(): boolean {
        const editor = this.active?.component.editor;
        if (!editor?.newlineAndIndentContinueMarkdownList) {
            return false;
        }
        editor.newlineAndIndentContinueMarkdownList();
        return true;
    }

    openCell(cell: EditableCell, select: CellSelection): void {
        const table = this.getActiveTable();
        if (table && !this.editCell(table, cell.index, select)) {
            this.showSource(table, getCellOffset(this.view.state, table, cell.index));
        }
    }

    leaveTable(side: 'before' | 'after'): void {
        const table = this.getActiveTable();
        this.close();
        if (table) {
            this.placeCursorBeside(table, side);
        }
    }

    placeCursorBeside(table: RenderedTable, side: 'before' | 'after'): void {
        const { doc } = this.view.state;
        const line = side === 'before' ? table.startLine - 1 : table.endLine + 1;
        if (line < 1 || line > doc.lines) {
            const offset = side === 'before' ? 0 : doc.length;
            this.view.dispatch({
                changes: { from: offset, insert: '\n' },
                selection: { anchor: side === 'before' ? 0 : offset + 1 },
                scrollIntoView: true,
                userEvent: 'input'
            });
        } else {
            this.view.dispatch({
                selection: { anchor: doc.line(line).from },
                scrollIntoView: true,
                userEvent: 'select'
            });
        }
        this.view.focus();
    }

    insertRow(index: number, column: number): void {
        const { active } = this;
        const table = this.getActiveTable();
        if (!active || !table) {
            return;
        }
        const lines = createEditor(table)?.insertRow(index - 1);
        if (!lines) {
            if (index <= 0 || index >= active.table.rows.length) {
                this.leaveTable(index <= 0 ? 'before' : 'after');
            } else {
                this.refuseCommand();
            }
            return;
        }

        this.close();
        const edit = createSourceMap(this.view.state, table).createEdit(lines);
        this.dispatchEdit(edit, EditorSelection.single(edit.locate({ line: 0, column: 0 })), 'input');
        const extended = findTableAtLine(this.view.state, table.startLine);
        const host = getCellEditorHost(this.view.state);
        const tableView = extended && this.findView(extended);
        const cell = tableView && host &&
            new EditableTable(tableView, host, this).getCellAt(index, column);
        if (!cell || !this.editCell(extended, cell.index, () => EditorSelection.single(0))) {
            this.view.focus();
        }
    }

    refuseCommand(): void {
        new Notice(MESSAGES.TABLE_COMMAND_UNSUPPORTED);
    }

    addMenuItems(menu: Menu, cell: EditableCell): void {
        if (cell.index !== 'caption') {
            menu.addItem(item => item
                .setSection('table')
                .setIcon('lucide-arrow-down')
                .setTitle('Add row below')
                .onClick(() => this.insertRow(cell.row + 1, cell.col)));
        }
        menu.addItem(item => item
            .setSection('table')
            .setIcon('code-2')
            .setTitle('Edit table source')
            .onClick(() => this.showSourceOfCursor()));
    }

    containsRange(from: number, to: number): boolean {
        const table = this.getActiveTable();
        return table !== null &&
            table.from <= Math.min(from, to) && Math.max(from, to) <= table.to;
    }

    /** Obsidian removes the editor of a cell when another editor receives the focus. */
    finishCell(): void {
        const { active } = this;
        if (active && active.table.editor.tableCell !== active.component && !this.isDispatching) {
            this.forgetActive();
        }
    }

    /** Find the state of a rendered table. Text before it may have changed since. */
    findTable(tableView: PandocTableView): RenderedTable | null {
        const { state } = this.view;
        return findTableAtLine(state, state.doc.lineAt(this.view.posAtDOM(tableView.element)).number);
    }

    private openEditor(
        host: CellEditorHost,
        table: EditableTable,
        cell: EditableCell,
        base: PandocTableEditor,
        { text }: TableCellText,
        { from }: RenderedTable
    ): void {
        const previous = this.active;
        previous?.releaseHost();
        this.active = null;
        const component = host.editTableCell(table, cell);
        if (previous && previous.table !== table) {
            this.releaseView(previous.table.view);
        }
        table.view.isEdited = true;
        this.active = {
            table,
            index: cell.index,
            component,
            from,
            base,
            text,
            releaseHost: reserveCellEditor(host)
        };
        controllers.set(component.cm, this);
        this.setCellText(this.active, text);
    }

    private close(): void {
        const { active } = this;
        if (!active) {
            return;
        }
        const host = active.table.editor;
        this.forgetActive();
        if (host.tableCell === active.component) {
            host.destroyTableCell();
        }
    }

    private forgetActive(): void {
        const { active } = this;
        this.active = null;
        if (active) {
            active.releaseHost();
            this.releaseView(active.table.view);
        }
    }

    private releaseView(tableView: PandocTableView): void {
        tableView.isEdited = false;
        tableView.release();
    }

    private setCellText({ component }: ActiveCell, text: string): void {
        const { cm } = component;
        const { length } = cm.state.doc;
        cm.dispatch({
            changes: { from: 0, to: length, insert: text },
            selection: EditorSelection.create(cm.state.selection.ranges.map(({ anchor, head }) =>
                EditorSelection.range(
                    Math.min(anchor, text.length),
                    Math.min(head, text.length)
                )), cm.state.selection.mainIndex),
            annotations: [cellSynchronization.of(true), Transaction.addToHistory.of(false)]
        });
    }

    /** Obsidian must not take a change of a cell for one of its own tables. */
    private dispatchEdit(
        { changes }: TableSourceEdit,
        selection: EditorSelection,
        userEvent: string | undefined
    ): void {
        const host = this.active?.table.editor;
        const tableCell = host?.tableCell ?? null;
        const isEdit = changes !== null;
        this.isDispatching = true;
        try {
            if (host) {
                host.tableCell = null;
            }
            this.view.dispatch({
                changes: changes ?? undefined,
                selection,
                annotations: [
                    cellEdit.of(true),
                    ...isEdit && userEvent ? [Transaction.userEvent.of(userEvent)] : []
                ],
                filter: false,
                scrollIntoView: false
            });
        } finally {
            if (host) {
                host.tableCell = tableCell;
            }
            this.isDispatching = false;
        }
    }

    /** Follow a change of the main editor which did not come from the active cell. */
    private synchronize(active: ActiveCell): void {
        const table = this.getActiveTable();
        const editor = table && createEditor(table);
        const { main } = this.view.state.selection;
        const target = table && editor && this.containsRange(main.from, main.to)
            ? locateSelection(this.view.state, table, editor)
            : null;
        const isSameTable = table && !table.showsSource &&
            this.findView(table) === active.table.view;
        if (!target || !isSameTable) {
            const hadFocus = hasFocusOrLostIt(active.component.cm);
            this.close();
            if (hadFocus) {
                this.view.focus();
            }
            return;
        }
        if (target.index !== active.index) {
            this.editCell(table, target.index, () => target.selection);
            return;
        }

        const text = editor?.read(active.index)?.text ?? '';
        const { texts } = table.located.contained;
        if (active.base.write(active.index, active.text)?.join('\n') !== texts.join('\n')) {
            if (active.base.write(active.index, text)?.join('\n') !== texts.join('\n')) {
                active.base = editor!;
            }
            active.text = text;
            this.setCellText(active, text);
        }
        const { cm } = active.component;
        const clamp = (offset: number): number => Math.min(offset, cm.state.doc.length);
        const { anchor, head } = target.selection.main;
        cm.dispatch({
            selection: { anchor: clamp(anchor), head: clamp(head) },
            annotations: cellSynchronization.of(true)
        });
        active.table.getCell(active.index)?.scrollIntoView();
    }

    /** A cursor of the main editor would be invisible in a rendered table. */
    private scheduleOpening(): void {
        if (this.openTimer !== null || !this.getTableAtCursor()) {
            return;
        }
        this.openTimer = window.setTimeout(() => {
            this.openTimer = null;
            const table = this.active ? null : this.getTableAtCursor();
            const editor = table && createEditor(table);
            const target = table && editor && locateSelection(this.view.state, table, editor);
            if (table && !(target && this.editCell(table, target.index, () => target.selection))) {
                const { anchor, head } = this.view.state.selection.main;
                this.showSource(table, head, anchor);
            }
        });
    }

    private getTableAtCursor(): RenderedTable | null {
        const { state } = this.view;
        const { main, ranges } = state.selection;
        if (!this.view.hasFocus || ranges.length > 1 ||
            state.facet(renderedTables).length === 0) {
            return null;
        }
        const table = findTableAtLine(state, state.doc.lineAt(main.head).number);
        const isInTable = table && !table.showsSource && main.from >= table.from &&
            main.to <= table.to && (main.empty || main.from > table.from || main.to < table.to);
        return isInTable ? table : null;
    }

    getActiveTable(): RenderedTable | null {
        if (!this.active) {
            return null;
        }
        const { state } = this.view;
        const line = state.doc.lineAt(Math.min(this.active.from, state.doc.length)).number;
        const table = findTableAtLine(state, line);
        return table?.startLine === line ? table : null;
    }

    private findView({ startLine }: RenderedTable): PandocTableView | null {
        const { doc } = this.view.state;
        const elements = this.view.contentDOM.querySelectorAll<HTMLElement>(
            `.${CSS_CLASSES.TABLE_WIDGET}`
        );
        const element = Array.from(elements).find(candidate =>
            PandocTableView.get(candidate) &&
            doc.lineAt(this.view.posAtDOM(candidate)).number === startLine);
        return element ? PandocTableView.get(element) : null;
    }
}

export const tableCellController = ViewPlugin.fromClass(TableCellController);

/** The controller of the table to which the editor of a cell belongs. */
export function getControllerOfCell(view: EditorView): TableCellController | null {
    return controllers.get(view) ?? null;
}

/** An editor silently loses the focus when its element is removed. */
function hasFocusOrLostIt({ dom, hasFocus }: EditorView): boolean {
    const { activeElement, body } = dom.ownerDocument;
    return hasFocus || (!dom.isConnected && (activeElement === null || activeElement === body));
}

export function selectAll(view: EditorView): EditorSelection {
    return EditorSelection.single(0, view.state.doc.length);
}

/** Show the source of the table at the cursor, or only check whether there is one. */
export function editTableSource(editor: Editor, checking: boolean): boolean {
    const { cm } = editor as Editor & { cm: EditorView };
    const controller = getControllerOfCell(cm) ?? cm.plugin(tableCellController);
    if (!controller?.canShowSourceOfCursor()) {
        return false;
    }
    return checking || controller.showSourceOfCursor();
}
