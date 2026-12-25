/** Maps text, selections, and changes between a table cell and the document. */
import {
    ChangeSpec,
    EditorSelection,
    EditorState,
    Transaction,
    TransactionSpec
} from '@codemirror/state';

import type { TableCellText } from '../../shared/tables/editing/cellText';
import type { TableCellIndex } from '../../shared/tables/editing/tableEditor';
import type { RenderedTable } from './tableModel';
import type { TableSourceEdit } from './tableSourceMap';

import { locateCell } from '../../shared/tables/editing/cellLocation';
import { getSourcePosition, getTextOffset } from '../../shared/tables/editing/cellText';
import { PandocTableEditor } from '../../shared/tables/editing/tableEditor';
import { TableSourceMap } from './tableSourceMap';

/** Read a table to edit its source. Returns null if the lines are no table. */
export function createSourceEditor(
    { located, context }: RenderedTable,
    lines: readonly string[] = located.contained.texts
): PandocTableEditor | null {
    return PandocTableEditor.create(lines, context.options, located.contained.context);
}

export function createSourceMap(
    { doc }: EditorState,
    { startLine, located }: RenderedTable
): TableSourceMap {
    return new TableSourceMap(doc, startLine, located.contained);
}

/** Offset in the document of the start of a cell. */
export function getCellOffset(
    state: EditorState,
    table: RenderedTable,
    index: TableCellIndex
): number {
    const map = createSourceMap(state, table);
    const text = createSourceEditor(table)?.read(index);
    return text && text.spans.length > 0 ? map.locate(getSourcePosition(text, 0)) : map.from;
}

/** The cell which contains the main selection, if it is in one cell. */
export function locateSelection(
    state: EditorState,
    table: RenderedTable,
    sourceEditor: PandocTableEditor
): { index: TableCellIndex; selection: EditorSelection } | null {
    const map = createSourceMap(state, table);
    const { main } = state.selection;
    const anchor = locateCell(sourceEditor, map.find(main.anchor));
    const head = main.empty ? anchor : locateCell(sourceEditor, map.find(main.head));
    return anchor && head && anchor.index === head.index
        ? { index: head.index, selection: EditorSelection.single(anchor.offset, head.offset) }
        : null;
}

/** Let the main selection follow the cursor of the cell, as commands and undo use it. */
export function getMainSelection(
    selection: EditorSelection,
    { locate }: TableSourceEdit,
    text: TableCellText | null | undefined
): EditorSelection {
    if (!text || text.spans.length === 0) {
        return EditorSelection.single(locate({ line: 0, column: 0 }));
    }
    const mapOffset = (offset: number): number => locate(getSourcePosition(text, offset));
    return EditorSelection.create(
        selection.ranges.map(({ anchor, head }) =>
            EditorSelection.range(mapOffset(anchor), mapOffset(head))),
        selection.mainIndex
    );
}

/**
 * Translate a change of the document into one of the editor of a cell. Returns
 * null if the change is not entirely in the cell.
 */
export function createCellEdit(
    transaction: Transaction,
    table: RenderedTable,
    text: TableCellText,
    cellState: EditorState
): TransactionSpec | null {
    if (text.text !== cellState.doc.toString()) {
        return null;
    }
    const map = createSourceMap(transaction.startState, table);
    const findOffset = (offset: number): number | null =>
        offset < map.from || offset > map.to ? null : getTextOffset(text, map.find(offset));
    const specs: ChangeSpec[] = [];
    let isInCell = true;
    transaction.changes.iterChanges((from, to, _newFrom, _newTo, insert) => {
        const start = findOffset(from);
        const end = findOffset(to);
        if (start === null || end === null || end < start) {
            isInCell = false;
        } else {
            specs.push({ from: start, to: end, insert });
        }
    });
    if (!isInCell) {
        return null;
    }

    const changes = cellState.changes(specs);
    const inverted = transaction.changes.invertedDesc;
    const mapOffset = (offset: number): number => {
        const oldOffset = inverted.mapPos(offset, 1);
        const inserted = offset - transaction.changes.mapPos(oldOffset, -1);
        const start = changes.mapPos(findOffset(oldOffset) ?? 0, -1);
        return Math.min(changes.newLength, Math.max(0, start + inserted));
    };
    return {
        changes,
        selection: EditorSelection.create(
            transaction.newSelection.ranges.map(({ anchor, head }) =>
                EditorSelection.range(mapOffset(anchor), mapOffset(head))),
            transaction.newSelection.mainIndex
        ),
        userEvent: transaction.annotation(Transaction.userEvent)
    };
}
