import { EditorSelection } from '@codemirror/state';
import { EditorView, WidgetType } from '@codemirror/view';

import type { TableViewContent, TableViewHandlers } from './tableView';

import { getCellEditorHost } from './cellEditorHost';
import { tableCellController } from './tableCellController';
import type { TableCellController } from './tableCellController';
import { getCellOffset } from './tableCellMapping';
import { PandocTableView } from './tableView';

const ESTIMATED_ROW_HEIGHT = 32;

/** Displays one table block, including its caption, in place of its source. */
export class PandocTableWidget extends WidgetType {
    private readonly key: string;

    constructor(readonly content: TableViewContent & { startLine: number }) {
        super();
        const { located, sourceLines, context } = content;
        const { options, linkDefinitions, precedingNotes, sourcePath, transformText, textStyles } =
            context;
        const source = sourceLines.join('\n');
        this.key = JSON.stringify([
            transformText(source),
            textStyles,
            options,
            linkDefinitions,
            Array.from(context.noteLabels).filter(label => source.includes(`[^${label}]`)),
            precedingNotes,
            sourcePath,
            located.containerColumns,
            located.quoteDepth,
            located.fencedDivDepth
        ]);
    }

    eq(other: WidgetType): boolean {
        return other instanceof PandocTableWidget && other.key === this.key;
    }

    get estimatedHeight(): number {
        const { head, body, foot, caption } = this.content.located.table;
        const rows = head.length + body.length + foot.length + (caption?.source ? 1 : 0);
        return rows * ESTIMATED_ROW_HEIGHT;
    }

    toDOM(view: EditorView): HTMLElement {
        const controller = view.plugin(tableCellController);
        // The editor drops elements which are out of sight, along with an open cell.
        const editedView = controller?.getEditedView(this.content);
        if (editedView?.update(this.content)) {
            return editedView.element;
        }
        return new PandocTableView(this.content, createHandlers(view, controller)).element;
    }

    updateDOM(element: HTMLElement): boolean {
        return PandocTableView.get(element)?.update(this.content) ?? false;
    }

    destroy(element: HTMLElement): void {
        // The element is only removed from the document after this call.
        window.setTimeout(() => PandocTableView.get(element)?.release());
    }

    /** The widget places the cursor itself, and leaves links to the browser. */
    ignoreEvent(): boolean {
        return true;
    }
}

function createHandlers(
    view: EditorView,
    controller: TableCellController | null
): TableViewHandlers {
    const editCell: TableViewHandlers['editCell'] = (tableView, index, { clientX, clientY }) => {
        const table = controller?.findTable(tableView);
        if (!controller || !table) {
            return;
        }
        if (index === null) {
            controller.placeCursorBeside(table, 'after');
            return;
        }
        const isOpened = controller.editCell(table, index, cell => EditorSelection.single(
            cell.posAtCoords({ x: clientX, y: clientY }, false)
        ));
        if (!isOpened) {
            controller.showSource(table, getCellOffset(view.state, table, index));
        }
    };
    return {
        editCell,
        openCellMenu: (tableView, index, event) => {
            editCell(tableView, index, event);
            const cell = getCellEditorHost(view.state)?.tableCell;
            if (cell) {
                // Otherwise the main editor opens its menu instead of the one of the cell.
                event.preventDefault();
                event.stopPropagation();
                cell.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', event));
            }
        },
        editSource: getCellEditorHost(view.state) && (tableView => {
            const table = controller?.findTable(tableView);
            if (table) {
                controller?.showSource(table, getCellOffset(view.state, table, 0));
            }
        }),
        requestMeasure: () => view.requestMeasure()
    };
}
