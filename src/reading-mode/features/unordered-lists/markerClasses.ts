import { MarkdownPostProcessorContext } from 'obsidian';

import type { PandocContainerLine } from '../../../shared/tables/blockWalker';
import type { SectionInfo } from '../../../shared/types/obsidian-extended';

import { CSS_CLASSES } from '../../../core/constants';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createFragmentLines } from '../../../shared/tables/documentTables';
import { DEFAULT_SETTINGS, SettingSwitches } from '../../../shared/types/settingsTypes';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import {
    getAllUnorderedMarkerClasses,
    getUnorderedMarkerClass
} from '../../../shared/utils/unorderedListMarkers';
import { getDocumentLines } from '../../utils/documentLines';
import { isInEmbed } from '../../utils/sectionContent';

const LINE_ATTRIBUTE = 'data-line';
/** What starts an item, or a footnote, whose element is an item too. */
const ITEM_START = /[\s>]*(?:(?:([-+*])|\d+[.)])(?=\s|$)|\[\^[^\s\]]+\]:)/y;
const UNORDERED_ITEM = /^ {0,3}([-+*])(?=\s|$)/;
/** Content which is not rendered where its source is, or has been marked before. */
const FOOTNOTES = '.footnotes';
const FOOTNOTE = `${FOOTNOTES} > ol > li`;
const SEPARATE_CONTENT = `${FOOTNOTES}, table, dl`;
const BLOCK = /^(?:UL|OL|DL|PRE|TABLE|BLOCKQUOTE|DIV)$/;

/** The marker of an unordered item, and the text on its line. */
interface SourceItem {
    marker: string;
    text: string;
}

/** Find list items, except those of embedded notes, which have their own lines. */
function getListItems(element: HTMLElement): HTMLElement[] {
    return Array.from(element.querySelectorAll('li')).filter(item => !isInEmbed(item, element));
}

function isUnordered(item: HTMLElement): boolean {
    return item.parentElement?.tagName === 'UL';
}

function showMarker(item: HTMLElement, marker: string | undefined): void {
    const markerClass = marker ? getUnorderedMarkerClass(marker) : null;
    item.classList.remove(...getAllUnorderedMarkerClasses());
    if (markerClass) {
        item.classList.add(CSS_CLASSES.UNORDERED_LIST_MARKER, markerClass);
    }
}

export function clearUnorderedListMarkerClasses(element: HTMLElement): void {
    getListItems(element).filter(isUnordered).forEach(item => showMarker(item, undefined));
}

/** Style the unordered items of an element, whose source is that of its section. */
export function applyUnorderedListMarkerClasses(
    element: HTMLElement,
    context: MarkdownPostProcessorContext,
    settings: Partial<SettingSwitches> = DEFAULT_SETTINGS
): void {
    if (!element.querySelector('ul')) {
        return;
    }
    const section = element.closest<HTMLElement>('.markdown-preview-section');
    const sectionInfo = context.getSectionInfo(element) ??
        (section ? context.getSectionInfo(section) : null);
    if (!sectionInfo?.text) {
        return;
    }
    if (element.querySelector(`li[${LINE_ATTRIBUTE}]`)) {
        applyMarkersOfLines(element, sectionInfo);
    } else {
        const { text, lineStart, lineEnd } = sectionInfo;
        const lines = createFragmentLines(getDocumentLines(text).slice(lineStart, lineEnd + 1));
        applyMarkersOfSource(element, lines, settings);
    }
}

/** Style the items for which Obsidian tells the line, relative to the one of their section. */
export function applyMarkersOfLines(
    element: HTMLElement,
    { text, lineStart }: Pick<SectionInfo, 'text' | 'lineStart'>
): void {
    const lines = getDocumentLines(text);
    let previousLine: number | null = null;
    /** Where the content of the previous item starts, which can be another item. */
    let contentStart = 0;
    getListItems(element).filter(item => item.hasAttribute(LINE_ATTRIBUTE)).forEach(item => {
        const line = lineStart + Number(item.getAttribute(LINE_ATTRIBUTE));
        const source = lines[line] ?? '';
        ITEM_START.lastIndex = line === previousLine ? contentStart : 0;
        const match = ITEM_START.exec(source);
        contentStart = match ? ITEM_START.lastIndex : source.length;
        previousLine = line;
        if (isUnordered(item)) {
            showMarker(item, match?.[1]);
        }
    });
}

/**
 * Style the items of Markdown which was rendered on its own. They have no lines, so that they are
 * told apart by their order and text.
 */
export function applyMarkersOfSource(
    element: HTMLElement,
    source: PandocContainerLine[],
    settings: Partial<SettingSwitches>
): void {
    const items = getListItems(element).filter(isUnordered);
    const isIn = (item: HTMLElement, selector: string): boolean => {
        const container = item.closest(selector);
        return container !== null && element.contains(container);
    };
    const ownItems = items.filter(item => !isIn(item, SEPARATE_CONTENT));
    const noteItems = items.filter(item => isIn(item, FOOTNOTES) && !isIn(item, 'table, dl'));
    if (ownItems.length === 0 && noteItems.length === 0) {
        return;
    }
    const { body, notes } = readSourceItems(source, settings);
    showMarkers(ownItems, findMarkers(ownItems, body));
    element.querySelectorAll(FOOTNOTE).forEach(note => {
        const shown = noteItems.filter(item => note.contains(item));
        // Notes are in the order of their references, which are not known here.
        const index = notes.findIndex(candidate => isShownBy(candidate, shown));
        if (shown.length > 0 && index >= 0) {
            showMarkers(shown, notes.splice(index, 1)[0].map(({ marker }) => marker));
        }
    });
}

function showMarkers(items: readonly HTMLElement[], markers: readonly (string | undefined)[]): void {
    items.forEach((item, index) => {
        if (markers[index]) {
            showMarker(item, markers[index]);
        }
    });
}

function isShownBy(source: readonly SourceItem[], items: readonly HTMLElement[]): boolean {
    return source.length === items.length && source.every(({ text }, index) =>
        containsInOrder(getWords(text), getWords(getFirstLine(items[index]))));
}

/** Read the items of a source, and those in each of its footnotes. */
function readSourceItems(
    source: PandocContainerLine[],
    settings: Partial<SettingSwitches>
): { body: SourceItem[]; notes: SourceItem[][] } {
    const body: SourceItem[] = [];
    const notes = new Map<number, SourceItem[]>();
    // Obsidian, which rendered the source, always accepts lists without a blank line before them.
    const options = createTableOptions({ ...settings, enableListsWithoutPrecedingBlankline: true });
    walkPandocBlocks(source, options, {
        onListItem: ({ texts, note, inDefinition }, start) => {
            const match = texts[start].match(UNORDERED_ITEM);
            if (!match || inDefinition) {
                return;
            }
            const items = note ? notes.get(note.line) ?? [] : body;
            items.push({ marker: match[1], text: texts[start].slice(match[0].length) });
            if (note) {
                notes.set(note.line, items);
            }
        }
    });
    return { body, notes: Array.from(notes.values()) };
}

/**
 * Find the markers of items. The source can have more of them, which are in a comment, or are
 * rendered later.
 */
function findMarkers(items: readonly HTMLElement[], source: readonly SourceItem[]): (string | undefined)[] {
    if (items.length === source.length) {
        return source.map(({ marker }) => marker);
    }
    const sourceWords = source.map(({ text }) => getWords(text));
    const indexes: (number | null)[] = [];
    let next = 0;
    for (const item of items) {
        const words = getWords(getFirstLine(item));
        let index = words.length === 0 ? source.length : next;
        while (index < source.length && !containsInOrder(sourceWords[index], words)) {
            index++;
        }
        const isFound = index < source.length;
        indexes.push(isFound ? index : null);
        next = isFound ? index + 1 : next;
    }
    fillGaps(indexes, source.length);
    return indexes.map(index => index === null ? undefined : source[index].marker);
}

/** Find the items whose text is not that of their source, if no other ones are at their place. */
function fillGaps(indexes: (number | null)[], sourceLength: number): void {
    for (let start = 0; start < indexes.length; start++) {
        if (indexes[start] !== null) {
            continue;
        }
        let end = start;
        while (end < indexes.length && indexes[end] === null) {
            end++;
        }
        const first = start === 0 ? 0 : (indexes[start - 1] as number) + 1;
        if ((indexes[end] ?? sourceLength) - first === end - start) {
            for (let index = start; index < end; index++) {
                indexes[index] = first + index - start;
            }
        }
        start = end;
    }
}

/** Get the first line of an item, but not that of a block in it. */
function getFirstLine(item: HTMLElement): string {
    const nodes = Array.from(item.childNodes);
    const end = nodes.findIndex(node => BLOCK.test(node.nodeName));
    const text = nodes.slice(0, end < 0 ? nodes.length : end).map(({ textContent }) => textContent).join('');
    return text.trim().split('\n', 1)[0];
}

function getWords(text: string): string[] {
    return text.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Whether some words are in others, which can also have those of links and attributes. */
function containsInOrder(words: readonly string[], shown: readonly string[]): boolean {
    let count = 0;
    for (const word of words) {
        count += word === shown[count] ? 1 : 0;
    }
    return count === shown.length;
}
