import type { PreviewSections } from '../../utils/previewSections';

import { getLineElements, shiftLines } from '../../utils/sectionContent';

/** Callouts are quotes in the source. */
export const QUOTE_SELECTOR = 'blockquote, .callout-content';

/** Return only list items owned directly by the supplied list. */
export function getDirectListItems(list: HTMLElement): HTMLLIElement[] {
    return Array.from(list.children)
        .filter((child): child is HTMLLIElement => child.tagName === 'LI');
}

/** Get the element of a quote which is next to the blocks around it. */
export function getQuoteBlock(quote: HTMLElement): HTMLElement {
    return quote.closest('.callout') ?? quote;
}

/** Move an item to the end of a quote or footnote, into its last list if that has the same kind. */
export function moveListItem(
    item: HTMLLIElement,
    destination: HTMLElement,
    preview: PreviewSections
): void {
    const list = item.parentElement as HTMLElement;
    const items = getDirectListItems(list);
    const itemIndex = items.indexOf(item);
    const last = destination.lastElementChild as HTMLElement | null;
    const target = last?.tagName === list.tagName ? last : createSimilarList(list, itemIndex);
    target.classList.add(...Array.from(list.classList));
    destination.append(target);
    appendListItem(item, target, preview);
    if (items.length === 1) {
        list.remove();
    } else if (isOrdered(list) && itemIndex === 0) {
        list.start++;
    }
}

/** Append an item to a list, which another section can show. The line of an item counts from there. */
export function appendListItem(item: HTMLElement, list: HTMLElement, preview: PreviewSections): void {
    const sections = [preview.getShownSection(item), preview.getShownSection(list)];
    const [start, targetStart] = sections.map(section =>
        section ? preview.getPosition(section)?.lineStart ?? 0 : 0);
    list.append(item);
    shiftLines(getLineElements([item]), start - targetStart);
}

export function isOrdered(list: HTMLElement): list is HTMLOListElement {
    return list.tagName === 'OL';
}

function createSimilarList(list: HTMLElement, itemIndex: number): HTMLElement {
    const similar = list.cloneNode(false) as HTMLElement;
    if (isOrdered(list) && isOrdered(similar)) {
        similar.start = list.start + itemIndex;
    }
    return similar;
}
