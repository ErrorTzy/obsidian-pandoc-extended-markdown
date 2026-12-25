/** Finds the tables of an editor, and the elements which display them. */
import type { EditorView } from '@codemirror/view';
import type { RenderedTable } from './tableModel';

import { CSS_CLASSES } from '../../core/constants';

import { findTableAtLine, renderedTables } from './tableModel';
import { PandocTableView } from './tableView';

/** Find the table which a view displays. Text before it may have changed since. */
export function findTableOfView(view: EditorView, { element }: PandocTableView): RenderedTable | null {
    return findTableAtLine(view.state, view.state.doc.lineAt(view.posAtDOM(element)).number);
}

/** Find the view which displays a table, unless it is out of sight. */
export function findTableView(view: EditorView, { startLine }: RenderedTable): PandocTableView | null {
    const elements = view.contentDOM.querySelectorAll<HTMLElement>(`.${CSS_CLASSES.TABLE_WIDGET}`);
    const element = Array.from(elements).find(candidate =>
        PandocTableView.get(candidate) &&
        view.state.doc.lineAt(view.posAtDOM(candidate)).number === startLine);
    return element ? PandocTableView.get(element) : null;
}

/** Find the rendered table in which the focused editor has its only selection. */
export function findTableAtCursor({ hasFocus, state }: EditorView): RenderedTable | null {
    const { main, ranges } = state.selection;
    if (!hasFocus || ranges.length > 1 || state.facet(renderedTables).length === 0) {
        return null;
    }
    const table = findTableAtLine(state, state.doc.lineAt(main.head).number);
    const isInTable = table && !table.showsSource && main.from >= table.from &&
        main.to <= table.to && (main.empty || main.from > table.from || main.to < table.to);
    return isInTable ? table : null;
}
