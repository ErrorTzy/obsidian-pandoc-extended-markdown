import { EditorSelection } from '@codemirror/state';
import { EditorView, KeyBinding } from '@codemirror/view';

import { isDashLine } from '../../shared/blocks/sourceLines';
import { getControllerOfCell, tableCellController } from './tableCellController';
import type { TableCellController } from './tableCellController';
import { findTableAtLine } from './tableModel';

/**
 * Vertical cursor movement skips block widgets, so tables and the dashed lines
 * of a table being edited could not be reached from the keyboard. Open a cell of
 * a rendered table instead, or move to the adjacent line of its source.
 */
export const tableKeymap: KeyBinding[] = [
    { key: 'ArrowDown', run: view => enterAdjacentLine(view, true) },
    { key: 'ArrowUp', run: view => enterAdjacentLine(view, false) }
];

/** Keys which work differently in a cell of a Pandoc table than in Obsidian's tables. */
export const tableCellKeymap: KeyBinding[] = [
    {
        key: 'Enter',
        run: view => runInCell(view, false, controller => controller.enterNextRow()),
        shift: view => runInCell(view, false, () => view.dispatch({
            ...view.state.replaceSelection('\n'),
            scrollIntoView: true,
            userEvent: 'input'
        }))
    },
    {
        // Lists in a cell would otherwise take the key to change their indentation.
        key: 'Tab',
        run: view => runInAnyCell(view, controller => controller.enterNextCell('end')),
        shift: view => runInAnyCell(view, controller => controller.enterNextCell('start'))
    }
];

/** Has a lower precedence, so that extensions can continue their own lists first. */
export const tableBlockKeymap: KeyBinding[] = [
    { key: 'Enter', run: view => runInCell(view, true, controller => controller.continueBlock()) }
];

function runInAnyCell(
    view: EditorView,
    run: (controller: TableCellController) => void
): boolean {
    const controller = getControllerOfCell(view);
    if (controller) {
        run(controller);
    }
    return controller !== null;
}

function runInCell(
    view: EditorView,
    hasBlockContent: boolean,
    run: (controller: TableCellController) => boolean | void
): boolean {
    const controller = getControllerOfCell(view);
    return !!controller && controller.hasBlockContent() === hasBlockContent &&
        run(controller) !== false;
}

function enterAdjacentLine(view: EditorView, forward: boolean): boolean {
    const { doc, selection } = view.state;
    const { main, ranges } = selection;
    if (ranges.length > 1 || !main.empty) {
        return false;
    }
    const line = doc.lineAt(main.head);
    const targetNumber = line.number + (forward ? 1 : -1);
    const table = findTableAtLine(view.state, targetNumber);
    if (!table) {
        return false;
    }
    const target = doc.line(targetNumber);
    const isInTable = table.startLine <= line.number && line.number <= table.endLine;
    if (isInTable && !isDashLine(target.text)) {
        return false;
    }
    // A wrapped line has further rows to cross before the cursor leaves it.
    const next = view.moveVertically(main, forward).head;
    if (next >= line.from && next <= line.to && next !== main.head) {
        return false;
    }
    if (!table.showsSource &&
        view.plugin(tableCellController)?.enterTable(table, forward ? 'start' : 'end')) {
        return true;
    }

    const column = Math.min(main.head - line.from, target.length);
    view.dispatch({
        selection: EditorSelection.cursor(target.from + column),
        scrollIntoView: true,
        userEvent: 'select'
    });
    return true;
}
