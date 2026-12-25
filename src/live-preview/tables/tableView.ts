import { Component, setIcon } from 'obsidian';

import type { DocumentTable } from '../../shared/tables/documentTables';
import type { TableRenderContext } from '../../shared/rendering/tableContentRenderer';

import { CSS_CLASSES } from '../../core/constants';

import {
    getPandocTableContents,
    renderPandocTable,
    updatePandocTableWidths
} from '../../shared/rendering/tableRenderer';
import { countNoteReferences } from '../../shared/tables/noteReferences';
import { getPandocTableCells } from '../../shared/tables/types';
import type { TableCellIndex } from '../../shared/tables/editing/tableEditor';
import { isInCellEditor } from './cellEditorHost';
import { TableCellView } from './tableCellView';
import { addSourceClick, addTableLinks } from './tableInteractions';

const MAX_FENCED_DIV_DEPTH = 6;
/** Obsidian's own class for the button in the corner of a rendered block. */
const EDIT_BUTTON = 'edit-block-button';

export interface TableViewContent {
    located: DocumentTable;
    /** Source of the table, whose first line may begin with a list marker. */
    sourceLines: readonly string[];
    context: TableRenderContext;
}

export interface TableViewHandlers {
    /** The index is null for a click beside the cells. */
    editCell: (view: PandocTableView, index: TableCellIndex | null, event: MouseEvent) => void;
    openCellMenu: (view: PandocTableView, index: TableCellIndex, event: MouseEvent) => void;
    /** Missing if the table shows its source as soon as it is edited. */
    editSource: ((view: PandocTableView) => void) | null;
    requestMeasure: () => void;
}

/** The rendered table, which updates single cells while their source is edited. */
export class PandocTableView {
    private static readonly views = new WeakMap<HTMLElement, PandocTableView>();

    readonly element = document.createElement('div');
    readonly caption: TableCellView | null;
    readonly cells: TableCellView[];
    /** Set while a cell is edited, as the editor may drop the element when it scrolls away. */
    isEdited = false;
    private readonly component = new Component();
    private readonly shape: string;
    private readonly tableElement: HTMLTableElement;

    static get(element: HTMLElement): PandocTableView | null {
        return PandocTableView.views.get(element) ?? null;
    }

    constructor(
        public content: TableViewContent,
        private readonly handlers: TableViewHandlers
    ) {
        const { located, context } = content;
        this.shape = getShape(content);
        this.element.className = ['cm-embed-block', 'markdown-rendered', CSS_CLASSES.TABLE_WIDGET,
            ...getContainerClasses(located)].join(' ');
        applyIndentation(this.element, content);
        this.component.load();

        const views: TableCellView[] = [];
        this.tableElement = renderPandocTable(located.table, element => {
            views.push(new TableCellView(
                element,
                this.component,
                () => handlers.requestMeasure()
            ));
        });
        this.caption = located.table.caption?.source ? views.shift() ?? null : null;
        this.cells = views;
        this.element.appendChild(this.tableElement);
        this.renderContents();
        this.addInteractions();
        addTableLinks(this.element, context.app, context.sourcePath);
        PandocTableView.views.set(this.element, this);
    }

    /** Show new content in the same elements, unless the table has a different shape. */
    update(content: TableViewContent): boolean {
        if (getShape(content) !== this.shape) {
            return false;
        }
        this.content = content;
        updatePandocTableWidths(this.tableElement, content.located.table);
        this.renderContents();
        return true;
    }

    getCell(index: TableCellIndex): TableCellView | null {
        return index === 'caption' ? this.caption : this.cells[index] ?? null;
    }

    /** Called when the editor removes the element, and again once editing ends. */
    release(): void {
        if (!this.isEdited && !this.element.isConnected) {
            this.component.unload();
        }
    }

    private renderContents(): void {
        const { located, context } = this.content;
        const { divs, examples, noteLabels, transformText, textStyles } = context;
        const views = this.caption ? [this.caption, ...this.cells] : this.cells;
        let precedingNotes = context.precedingNotes;
        getPandocTableContents(located.table).forEach((content, index) => {
            const { source } = content;
            const notes = countNoteReferences(source, noteLabels);
            const ownExamples = examples?.own.filter(({ cell }) => cell === index) ?? [];
            const ownDivs = divs?.filter(({ cell }) => cell === index) ?? [];
            views[index].update({
                key: JSON.stringify([
                    transformText(source),
                    textStyles,
                    notes > 0 ? precedingNotes : 0,
                    notes,
                    content.blocks ? context.options : null,
                    context.linkDefinitions,
                    context.sourcePath,
                    ownExamples.map(({ number }) => number),
                    ownDivs.map(({ reference }) => reference.blockTitleText)
                ]),
                content,
                context: {
                    ...context,
                    precedingNotes,
                    examples: examples && { ...examples, own: ownExamples },
                    divs: ownDivs
                }
            });
            precedingNotes += notes;
        });
    }

    private addInteractions(): void {
        const { editCell, openCellMenu, editSource } = this.handlers;
        addSourceClick(this.element, (event, target) =>
            editCell(this, this.findIndex(target), event));
        this.element.addEventListener('contextmenu', event => {
            const index = this.findIndex(event.target as HTMLElement);
            if (index !== null && !isInCellEditor(event.target)) {
                openCellMenu(this, index, event);
            }
        });
        if (editSource) {
            const button = document.createElement('div');
            button.className = EDIT_BUTTON;
            button.setAttribute('aria-label', 'Edit table source');
            setIcon(button, 'code-2');
            button.addEventListener('click', event => {
                event.stopPropagation();
                editSource(this);
            });
            this.element.appendChild(button);
        }
    }

    private findIndex(target: HTMLElement): TableCellIndex | null {
        if (this.caption?.element.contains(target)) {
            return 'caption';
        }
        const index = this.cells.findIndex(({ element }) => element.contains(target));
        return index < 0 ? null : index;
    }
}

/** Everything which decides the elements of a table, apart from their content. */
function getShape({ located, sourceLines }: TableViewContent): string {
    const { table, containerColumns, quoteDepth } = located;
    return JSON.stringify([
        table.kind,
        table.columns.map(({ alignment }) => alignment),
        [table.head.length, table.body.map(row => row.length), table.foot.length],
        getPandocTableCells(table).map(({ rowSpan, colSpan }) => [rowSpan, colSpan]),
        table.caption && [table.caption.source !== '', table.caption.attributes],
        getContainerClasses(located),
        containerColumns - quoteDepth * 2,
        getListMarker(located, sourceLines)
    ]);
}

/** Continue the rail of a surrounding fenced div across the table. */
function getContainerClasses({ fencedDivDepth, quoteDepth }: DocumentTable): string[] {
    const depth = Math.min(fencedDivDepth, MAX_FENCED_DIV_DEPTH);
    const classes = depth > 0
        ? ['cm-pem-fenced-div-line', 'cm-pem-fenced-div-content',
            `cm-pem-fenced-div-depth-${depth}`]
        : [];
    if (depth > 1) {
        classes.push('cm-pem-fenced-div-inner');
    }
    if (quoteDepth > 0) {
        classes.push('HyperMD-quote', 'cm-line');
    }
    return classes;
}

function getListMarker(
    { containerColumns }: DocumentTable,
    sourceLines: readonly string[]
): string {
    return sourceLines[0].slice(0, containerColumns).replace(/^(?: {0,3}> ?)+/, '').trim();
}

/** Align the table with its list item, and keep a marker it shares a line with. */
function applyIndentation(
    element: HTMLElement,
    { located, sourceLines }: TableViewContent
): void {
    const marker = getListMarker(located, sourceLines);
    const columns = located.containerColumns - located.quoteDepth * 2;
    if (columns > 0) {
        element.style.setProperty('--pem-table-indent', `${columns}ch`);
    }
    if (marker) {
        const markerElement = document.createElement('span');
        markerElement.className = CSS_CLASSES.TABLE_LIST_MARKER;
        markerElement.textContent = /^[-+*]$/.test(marker) ? '•' : marker;
        element.appendChild(markerElement);
    }
}
