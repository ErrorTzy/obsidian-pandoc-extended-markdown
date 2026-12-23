import type { PandocTable, PandocTableAttributes, PandocTableCell } from '../tables/types';

import { getHtmlAttributeName } from '../tables/htmlAttributes';
import { getPandocTableCells } from '../tables/types';

export interface PandocTableContent {
    source: string;
    blocks: boolean;
}

/** Fills a table cell or caption element with its rendered Markdown. */
export type PandocTableContentRenderer = (
    element: HTMLElement,
    content: PandocTableContent
) => void;

/** Contents of a table in the order in which they are rendered: its caption, then its cells. */
export function getPandocTableContents(table: PandocTable): PandocTableContent[] {
    const caption = table.caption?.source;
    return [
        ...caption ? [{ source: caption, blocks: false }] : [],
        ...getPandocTableCells(table).map(cell => createCellContent(table, cell))
    ];
}

function createCellContent({ kind }: PandocTable, { source }: PandocTableCell): PandocTableContent {
    return { source, blocks: kind === 'grid' };
}

/** Build the same table markup as Pandoc's HTML5 writer. */
export function renderPandocTable(
    table: PandocTable,
    renderContent: PandocTableContentRenderer
): HTMLTableElement {
    const element = document.createElement('table');
    if (table.caption) {
        applyAttributes(element, table.caption.attributes);
    }
    applyTableWidth(element, table);

    if (table.caption?.source) {
        const caption = document.createElement('caption');
        renderContent(caption, { source: table.caption.source, blocks: false });
        element.appendChild(caption);
    }
    const columnGroup = createColumnGroup(table);
    if (columnGroup) {
        element.appendChild(columnGroup);
    }
    appendSection(element, table, 'thead', table.head, renderContent);
    appendSection(element, table, 'tbody', table.body, renderContent);
    appendSection(element, table, 'tfoot', table.foot, renderContent);
    return element;
}

function applyAttributes(element: HTMLElement, attributes: PandocTableAttributes): void {
    if (attributes.id) {
        element.id = attributes.id;
    }
    const classes = Array.from(new Set(attributes.classes));
    if (classes.length > 0) {
        element.className = classes.join(' ');
    }
    const applied = new Set<string>();
    attributes.keyValues.forEach(([key, value]) => {
        const name = getHtmlAttributeName(key);
        if (name === null || applied.has(key)) {
            return;
        }
        applied.add(key);
        element.setAttribute(name, value);
    });
}

/** A table narrower than the page gets a total width unless the author set a style. */
function applyTableWidth(element: HTMLElement, table: PandocTable): void {
    const total = table.columns.reduce((sum, column) => sum + (column.width ?? 0), 0);
    if (total > 0 && total < 1 && !element.hasAttribute('style')) {
        element.style.width = `${roundHalfEven(total * 100)}%`;
    }
}

function roundHalfEven(value: number): number {
    const floor = Math.floor(value);
    if (value - floor === 0.5) {
        return floor % 2 === 0 ? floor : floor + 1;
    }
    return Math.round(value);
}

/** Relative widths follow the source, so they change while a cell is edited. */
export function updatePandocTableWidths(element: HTMLTableElement, table: PandocTable): void {
    if (!table.caption?.attributes.keyValues.some(([key]) => key === 'style')) {
        element.style.removeProperty('width');
        if (element.style.length === 0) {
            element.removeAttribute('style');
        }
        applyTableWidth(element, table);
    }
    element.querySelector(':scope > colgroup')?.remove();
    const columnGroup = createColumnGroup(table);
    if (columnGroup) {
        element.insertBefore(columnGroup, element.querySelector(':scope > :is(thead, tbody, tfoot)'));
    }
}

function createColumnGroup(table: PandocTable): HTMLElement | null {
    if (table.columns.every(column => column.width === null)) {
        return null;
    }
    const group = document.createElement('colgroup');
    table.columns.forEach(column => {
        const columnElement = document.createElement('col');
        if (column.width !== null) {
            columnElement.style.width = `${Math.trunc(column.width * 100)}%`;
        }
        group.appendChild(columnElement);
    });
    return group;
}

function appendSection(
    element: HTMLTableElement,
    table: PandocTable,
    tagName: 'thead' | 'tbody' | 'tfoot',
    rows: PandocTableCell[][],
    renderContent: PandocTableContentRenderer
): void {
    if (rows.length === 0) {
        return;
    }
    const section = document.createElement(tagName);
    const occupiedRows: number[] = table.columns.map(() => 0);
    rows.forEach(row => {
        const rowElement = document.createElement('tr');
        let column = 0;
        row.forEach(cell => {
            while (occupiedRows[column] > 0) {
                column++;
            }
            rowElement.appendChild(createCellElement(
                table, cell, column, tagName === 'thead' ? 'th' : 'td', renderContent
            ));
            for (let span = 0; span < cell.colSpan; span++) {
                occupiedRows[column + span] = cell.rowSpan;
            }
            column += cell.colSpan;
        });
        occupiedRows.forEach((remaining, index) => {
            occupiedRows[index] = Math.max(remaining - 1, 0);
        });
        section.appendChild(rowElement);
    });
    element.appendChild(section);
}

function createCellElement(
    table: PandocTable,
    cell: PandocTableCell,
    column: number,
    tagName: 'th' | 'td',
    renderContent: PandocTableContentRenderer
): HTMLTableCellElement {
    const element = document.createElement(tagName);
    if (cell.colSpan > 1) {
        element.colSpan = cell.colSpan;
    }
    if (cell.rowSpan > 1) {
        element.rowSpan = cell.rowSpan;
    }
    const alignment = table.columns[column]?.alignment ?? 'default';
    if (alignment !== 'default') {
        element.style.textAlign = alignment;
    }
    renderContent(element, createCellContent(table, cell));
    return element;
}
