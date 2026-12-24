import { MarkdownPostProcessorContext } from 'obsidian';

import type { SectionInfo } from '../../../shared/types/obsidian-extended';

import { CSS_CLASSES } from '../../../core/constants';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { DEFAULT_SETTINGS } from '../../../shared/types/settingsTypes';
import { TableSettings, createTableOptions } from '../../../shared/utils/tableOptions';
import {
    getAllUnorderedMarkerClasses,
    getUnorderedMarkerClass
} from '../../../shared/utils/unorderedListMarkers';
import { getDocumentLines } from '../../utils/documentAnalysis';
import { isInEmbed } from '../../utils/sectionContent';

const LINE_ATTRIBUTE = 'data-line';
/** What starts an item, or a footnote, whose element is an item too. */
const ITEM_START = /[\s>]*(?:(?:([-+*])|\d+[.)])(?=\s|$)|\[\^[^\s\]]+\]:)/y;
const UNORDERED_ITEM = /^ {0,3}([-+*])(?=\s|$)/;
/** Content which is not rendered where its source is, or has been marked before. */
const SEPARATE_CONTENT = '.footnotes, table, dl';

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
    settings: TableSettings = DEFAULT_SETTINGS
): void {
    if (!element.querySelector('ul')) {
        return;
    }
    const section = element.closest('.markdown-preview-section');
    const sectionInfo = context.getSectionInfo(element) ??
        (section ? context.getSectionInfo(section) : null);
    if (!sectionInfo?.text) {
        return;
    }
    if (element.querySelector(`li[${LINE_ATTRIBUTE}]`)) {
        applyMarkersOfLines(element, sectionInfo);
    } else {
        const { text, lineStart, lineEnd } = sectionInfo;
        applyMarkersOfSource(element, getDocumentLines(text).slice(lineStart, lineEnd + 1), settings);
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
 * Style the items of Markdown which was rendered on its own. They have no lines, so that this
 * only works if the source has as many items, and all of them are left as they are otherwise.
 */
export function applyMarkersOfSource(
    element: HTMLElement,
    source: readonly string[],
    settings: TableSettings
): void {
    const items = getListItems(element).filter(isUnordered);
    const ownItems = items.filter(item => {
        const separate = item.closest(SEPARATE_CONTENT);
        return !separate || !element.contains(separate);
    });
    if (ownItems.length === 0) {
        return;
    }
    const markers = readMarkers(source, settings);
    if (markers.length === ownItems.length) {
        ownItems.forEach((item, index) => showMarker(item, markers[index]));
    }
}

function readMarkers(source: readonly string[], settings: TableSettings): string[] {
    const markers: string[] = [];
    // Obsidian, which rendered the source, always accepts lists without a blank line before them.
    const options = createTableOptions({ ...settings, enableListsWithoutPrecedingBlankline: true });
    walkPandocBlocks(createDocumentLines(source), options, {
        onListItem: ({ texts, note, inDefinition }, start) => {
            const marker = texts[start].match(UNORDERED_ITEM)?.[1];
            if (marker && !note && !inDefinition) {
                markers.push(marker);
            }
        }
    });
    return markers;
}
