import { setIcon } from 'obsidian';

import type { SourceRange } from './sourceBlocks';
import type { ParsedSource } from './parsedSource';

import { walkPandocBlocks } from '../../shared/blocks/blockWalker';
import { getElementNodes } from '../utils/domUtils';
import { LINE_ATTRIBUTE } from '../utils/sectionContent';
import { createSourceLines, getPlacedBlocks } from './sourceBlocks';

/** An item of a list which Obsidian knows too. */
const NATIVE_ITEM = /^ {0,3}(?:[-+*]|\d+[.)])(?=\s|$)/;

const LISTS_IN_TEXT = /^(?: {0,3}(?!1[.)])\d+[.)] )*/;

/** A list item which Obsidian rendered, with its line in the document. */
export interface RenderedListItem {
    line: number;
}

/** Find the lines of list items, which Obsidian numbers from the start of their section. */
export function getRenderedItems(nodes: readonly Node[], sectionStart: number): RenderedListItem[] {
    return getElementNodes(nodes)
        .flatMap(node => Array.from(node.querySelectorAll(`li[${LINE_ATTRIBUTE}]`)))
        .map(item => ({ line: sectionStart + Number(item.getAttribute(LINE_ATTRIBUTE)) }));
}

/** Find the lines in the document of the list items which Obsidian makes of a source. */
export function readSourceItems(
    { blocks, firstLine, isWholeNote, lines, options }: ParsedSource,
    { lineStart, lineEnd }: SourceRange = { lineStart: 0, lineEnd: lines.length - 1 }
): RenderedListItem[] {
    const items: RenderedListItem[] = [];
    const placedBlocks = getPlacedBlocks(blocks);
    // Obsidian always accepts lists without a blank line before them.
    walkPandocBlocks(createSourceLines(
        lines.slice(lineStart, lineEnd + 1), lineStart === 0 ? { isWholeNote } : {}), {
        ...options,
        listsInterruptParagraphs: true
    }, {
        onListItem: (container, start, _end, { texts }) => {
            const line = lineStart + container.lines[start].line;
            if (!NATIVE_ITEM.test(container.texts[start]) ||
                placedBlocks.some(block => line >= block.lineStart && line <= block.lineEnd)) {
                return;
            }
            // For Pandoc, there is no list in `- 2. text`.
            const count = LISTS_IN_TEXT.exec(texts[0])?.[0].match(/\d+/g)?.length ?? 0;
            items.push(...Array.from({ length: count + 1 }, () => ({ line: firstLine + line })));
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
    sourceItems: readonly RenderedListItem[],
    /** The first line of the section which shows the items, if they are in one. */
    sectionStart: number | undefined
): void {
    const items = Array.from(root.querySelectorAll('li'));
    items.forEach((item, index) => {
        // The items are the same unless Obsidian found lists in the lines of a block.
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
