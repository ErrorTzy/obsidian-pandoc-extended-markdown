import { setIcon } from 'obsidian';

import type { TableSource } from './tableSource';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { getElementNodes } from '../../utils/domUtils';

const LINE_ATTRIBUTE = 'data-line';
/** An item of a list which Obsidian knows too. */
const NATIVE_ITEM = /^ {0,3}(?:[-+*]|\d+[.)])(?=\s|$)/;

/** A list item which Obsidian rendered, with its line in the document. */
export interface SourceListItem {
    line: number;
}

/** Find the lines of list items, which Obsidian numbers from the start of their section. */
export function getSourceListItems(nodes: readonly Node[], sectionStart: number): SourceListItem[] {
    return getElementNodes(nodes)
        .flatMap(node => Array.from(node.querySelectorAll(`li[${LINE_ATTRIBUTE}]`)))
        .map(item => ({ line: sectionStart + Number(item.getAttribute(LINE_ATTRIBUTE)) }));
}

/** Find the lines of the list items in a part of a document, except for those in its blocks. */
export function readSourceItems({ blocks, firstLine, lines, options }: TableSource): SourceListItem[] {
    const items: SourceListItem[] = [];
    // Obsidian always accepts lists without a blank line before them.
    walkPandocBlocks(createDocumentLines(lines), { ...options, listsInterruptParagraphs: true }, {
        onListItem: (container, start) => {
            const { line } = container.lines[start];
            if (NATIVE_ITEM.test(container.texts[start]) && !blocks.some(({ startLine, endLine }) =>
                line >= startLine && line <= endLine)) {
                items.push({ line: firstLine + line });
            }
        }
    });
    return items;
}

/**
 * Give list items which were rendered again what Obsidian adds to the items of a
 * section: the line which a checkbox toggles, bullets, and buttons to fold them.
 */
export function completeListItems(
    root: HTMLElement,
    sourceItems: readonly SourceListItem[],
    /** The first line of the section which shows the items, if they are in one. */
    sectionStart: number | undefined
): void {
    const items = Array.from(root.querySelectorAll('li'));
    items.forEach((item, index) => {
        // The items are the same unless Obsidian found lists in the lines of a table.
        if (sectionStart !== undefined && items.length === sourceItems.length) {
            const line = String(sourceItems[index].line - sectionStart);
            item.setAttribute(LINE_ATTRIBUTE, line);
            item.querySelector(':scope > .task-list-item-checkbox, :scope > p > .task-list-item-checkbox')
                ?.setAttribute(LINE_ATTRIBUTE, line);
        }
        if (item.querySelector('ul, ol')) {
            const indicator = document.createElement('span');
            indicator.className = 'list-collapse-indicator collapse-indicator collapse-icon';
            setIcon(indicator, 'right-triangle');
            item.prepend(indicator);
        }
        if (item.parentElement?.tagName === 'UL') {
            const bullet = document.createElement('span');
            bullet.className = 'list-bullet';
            item.prepend(bullet);
            item.parentElement.classList.add('has-list-bullet');
        }
    });
}
