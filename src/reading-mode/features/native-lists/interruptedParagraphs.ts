import type { InterruptedListParagraph } from '../../../shared/utils/listBlockValidator';
import type { PreviewSections } from '../../utils/previewSections';
import type { ListCorrection, ListDocument, ShownLists } from './listCorrections';
import type { ParsedNativeListLine } from './sourceLine';

import { CSS_CLASSES } from '../../../core/constants';
import { getBlockQuoteDepth, stripBlockQuoteDepth } from '../../../shared/utils/pandocBlockBoundaries';
import { escapePandocListMarker } from '../../../shared/utils/pandocListMarkers';
import { replaceSectionContent } from '../../utils/sectionContent';
import { findItemSuffix, promoteSuffix } from './itemSuffix';
import { QUOTE_SELECTOR, getDirectListItems, isOrdered } from './nativeListDom';
import { getItemLine } from './shownListItems';
import {
    escapeExcessBlockQuoteMarkers,
    findSourceItemSubtreeEnd,
    parseNativeListLine,
    rewriteIndentedBacktickCodeSpans,
    stripBlockQuotePrefix
} from './sourceLine';

const BACK_REFERENCE = 'a.footnote-backref';
const CALLOUT_TITLE = /^\[![^\]]+\]/;
/** Rules and fences which Pandoc reads as text if they are in a paragraph. */
const OBSIDIAN_BLOCK = /^ {0,3}(?:~{3,}|([*_])(?:[ \t]*\1){2,}[ \t]*$)/;
const FIRST_WORD = /[\p{L}\p{N}]+/u;
const BLOCK_IN_ITEM = 'ul, ol, pre, blockquote, table, dl, hr, div';

/** A list item which begins with a line of a paragraph. */
interface InterruptingItem extends ParsedNativeListLine {
    line: number;
}

interface ParagraphSource {
    paragraph: InterruptedListParagraph;
    items: InterruptingItem[];
    document: ListDocument;
}

/** The first items of a list, without the items in them. */
interface ItemsInParagraph {
    list: HTMLElement;
    items: HTMLLIElement[];
}

/** Find lists without the blank line which they need, so that they are part of a paragraph. */
export function findInterruptedParagraphs(document: ListDocument): ListCorrection[] {
    return document.analysis.interruptedParagraphs.flatMap(paragraph => {
        const items = readItems(paragraph, document);
        const outerItem = items.reduce<InterruptingItem | null>((outer, item) =>
            outer && outer.indentColumns < item.indentColumns ? outer : item, null);
        return outerItem ? [{
            startLine: paragraph.paragraphStartIndex,
            endLine: Math.max(paragraph.endIndex, findItemEnd(outerItem, document)),
            find: shown => findParagraph(shown, { paragraph, items, document })
        }] : [];
    });
}

function readItems(
    { listStartIndex, endIndex }: InterruptedListParagraph,
    { analysis: { invalidLines, sourceLines } }: ListDocument
): InterruptingItem[] {
    const items: InterruptingItem[] = [];
    for (let line = listStartIndex; line <= endIndex; line++) {
        const item = invalidLines.has(line) ? parseNativeListLine(sourceLines[line]) : null;
        if (item) {
            items.push({ ...item, line });
        }
    }
    return items;
}

function findItemEnd({ line, indentColumns }: InterruptingItem, { analysis }: ListDocument): number {
    return findSourceItemSubtreeEnd(line, indentColumns, analysis.sourceLines);
}

function findParagraph(shown: ShownLists, source: ParagraphSource): ReturnType<ListCorrection['find']> {
    const { preview } = shown;
    const { document, document: { analysis: { sourceLines } }, items } = source;
    const { endIndex, paragraphStartIndex } = source.paragraph;
    const lists = findItems(items, shown);
    const paragraph = lists && findParagraphBefore(lists[0].list, paragraphStartIndex, shown);
    if (!lists || !paragraph ||
        !preview.find(paragraphStartIndex, endIndex).sections.every(section => preview.isRendered(section))) {
        return null;
    }
    const lastList = lists[lists.length - 1];
    const lastItem = lastList.items[lastList.items.length - 1];
    const lastSourceItem = items.find(({ line }) => line === getItemLine(lastItem, preview)) ?? items[0];
    const itemEnd = findItemEnd(lastSourceItem, document);
    const itemLines = { startLine: lastSourceItem.line, paragraphEnd: endIndex, endLine: itemEnd };
    const suffix = findItemSuffix(lastItem, itemLines, document, shown);
    const isTextAfterBlank = !suffix && itemEnd > endIndex && hasBlocks(lastItem) &&
        stripBlockQuotePrefix(sourceLines[endIndex + 1]).trim() === '';
    const lastLine = isTextAfterBlank ? itemEnd : endIndex;
    return {
        source: createSource(source, lastLine, paragraph.closest('.callout-content') !== null),
        apply: rendered => {
            // Obsidian's paragraph can start earlier, for example at the fence of a div if those are off.
            if (getFirstWord(rendered) !== getFirstWord(paragraph)) {
                return;
            }
            const sections = findSectionsInParagraph(paragraph, source.paragraph, lastLine, preview);
            const removed = [paragraph, ...lists.flatMap(list => list.items)];
            keepBackReferences(removed, suffix?.blocks ?? [], rendered);
            if (suffix) {
                promoteSuffix(suffix, lastItem);
            }
            rendered.querySelectorAll('p').forEach(({ classList }) =>
                classList.add(CSS_CLASSES.PANDOC_INVALID_NATIVE_LIST));
            paragraph.replaceWith(...Array.from(rendered.childNodes));
            lists.forEach(list => removeItems(list, sourceLines, preview));
            sections.forEach(section => replaceSectionContent(section, []));
        }
    };
}

/** Returns null if Obsidian shows none of the items, or shows others before them. */
function findItems(sourceItems: readonly InterruptingItem[], shown: ShownLists): ItemsInParagraph[] | null {
    const lists: ItemsInParagraph[] = [];
    for (const { line, kind } of sourceItems) {
        const item = shown.items.getItem(line, kind);
        const list = item?.parentElement;
        const last = lists[lists.length - 1];
        // Obsidian can also show it as part of the text before it.
        if (!item || !list || last?.items[last.items.length - 1].contains(item)) {
            continue;
        }
        if (last?.list === list) {
            last.items.push(item);
        } else {
            lists.push({ list, items: [item] });
        }
    }
    const areFirst = lists.every(({ list, items }) =>
        items.every((item, index) => getDirectListItems(list)[index] === item));
    return lists.length > 0 && areFirst ? lists : null;
}

/** Find the paragraph before a list, which can be in a quote before it or before a quote around it. */
function findParagraphBefore(
    list: HTMLElement,
    startLine: number,
    shown: ShownLists
): HTMLElement | null {
    const { preview } = shown;
    let block = list;
    let previous = preview.getPrevious(block);
    while (!previous && block.parentElement?.tagName === 'BLOCKQUOTE' && !block.nextElementSibling) {
        block = block.parentElement;
        previous = preview.getPrevious(block);
    }
    // Obsidian can show quotes in between, whose lines are part of the paragraph as well.
    while (previous && !shown.isFromLine(previous, startLine)) {
        previous = preview.getPrevious(previous);
    }
    while (previous?.matches(`${QUOTE_SELECTOR}, .callout`)) {
        previous = previous.lastElementChild as HTMLElement | null;
    }
    return previous?.tagName === 'P' ? previous : null;
}

/** Whether an item has more than its first paragraph. */
function hasBlocks(item: HTMLElement): boolean {
    const paragraphs = Array.from(item.children).filter(({ tagName }) => tagName === 'P');
    return item.querySelector(BLOCK_IN_ITEM) !== null || paragraphs.length > 1;
}

/** Write the lines of a paragraph without quotes around it, and with escaped list markers. */
function createSource(
    { document: { analysis: { invalidLines, sourceLines } }, paragraph: { paragraphStartIndex } }: ParagraphSource,
    lastLine: number,
    isInCallout: boolean
): string {
    const depth = getBlockQuoteDepth(sourceLines[paragraphStartIndex]);
    const lines = rewriteIndentedBacktickCodeSpans(sourceLines.slice(paragraphStartIndex, lastLine + 1)
        .map((line, index) => invalidLines.has(paragraphStartIndex + index) ? escapePandocListMarker(line) : line)
        .map(line => escapeExcessBlockQuoteMarkers(line, depth))
    ).map(line => stripBlockQuoteDepth(line, depth))
        .map(line => OBSIDIAN_BLOCK.test(line) ? line.replace(/[*_~]/g, '\\$&') : line);
    return lines.slice(isInCallout && CALLOUT_TITLE.test(lines[0]) ? 1 : 0).join('\n');
}

function getFirstWord(element: HTMLElement): string | undefined {
    return element.textContent?.match(FIRST_WORD)?.[0];
}

/** Find the other sections which have nothing but lines of the paragraph, such as a quote in it. */
function findSectionsInParagraph(
    element: HTMLElement,
    { paragraphStartIndex }: InterruptedListParagraph,
    lastLine: number,
    preview: PreviewSections
): HTMLElement[] {
    const ownSection = preview.getSection(element);
    return preview.find(paragraphStartIndex, lastLine).sections.filter(section =>
        section !== ownSection && preview.isWithin(section, paragraphStartIndex, lastLine));
}

/** Move the links back to the text from a footnote to the end of its new paragraph. */
function keepBackReferences(
    removed: readonly HTMLElement[],
    keptBlocks: readonly HTMLElement[],
    rendered: HTMLElement
): void {
    const references = removed
        .flatMap(element => Array.from(element.querySelectorAll(BACK_REFERENCE)))
        .filter(reference => !keptBlocks.some(block => block.contains(reference)));
    const paragraphs = rendered.querySelectorAll('p');
    paragraphs[paragraphs.length - 1]?.append(...references);
}

function removeItems(
    { list, items }: ItemsInParagraph,
    lines: readonly string[],
    preview: PreviewSections
): void {
    items.forEach(item => item.remove());
    const next = list.firstElementChild as HTMLElement | null;
    if (next && isOrdered(list)) {
        const line = getItemLine(next, preview);
        list.start = parseNativeListLine(lines[line ?? -1] ?? '')?.startNumber ?? list.start + items.length;
    }
    // A quote can have had nothing else.
    let element: HTMLElement | null = list;
    while (element?.matches('ul, ol, blockquote') && element.childElementCount === 0) {
        const parent: HTMLElement | null = element.parentElement;
        element.remove();
        element = parent;
    }
}
