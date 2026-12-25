import { App, parseLinktext, resolveSubpath } from 'obsidian';

import { readFullSourceText } from './sourceText';
import { ReadingModeContext } from './types';

const EMBED_SELECTOR = '.internal-embed';
const PRINT_SELECTOR = '.print';

const DOCUMENT_SELECTOR = '.markdown-preview-view';

/** Whether an element shows a note at once, as in a PDF or an embed in one. */
export function isStaticDocument(context: ReadingModeContext): boolean {
    return !context.sectionInfo && context.element.matches(DOCUMENT_SELECTOR) &&
        isShownFromFile(context);
}

/** Read the source of an element which shows a note at once, as in an embed or a PDF. */
export async function readShownSource(context: ReadingModeContext): Promise<string | undefined> {
    const { element, app, sourcePath } = context;
    if (!isShownFromFile(context)) {
        return undefined;
    }
    const text = await readFullSourceText(sourcePath, app);
    const link = element.closest(EMBED_SELECTOR)?.getAttribute('src');
    const subpath = link ? parseLinktext(link).subpath : '';
    if (text === undefined || !subpath) {
        return text;
    }
    // An embed can show one heading or block of its note.
    const cache = (app as App | undefined)?.metadataCache.getCache(sourcePath);
    const target = cache ? resolveSubpath(cache, subpath) : null;
    return target ? text.slice(target.start.offset, target.end?.offset) : undefined;
}

/** Other views show any part of a note, or text which is not in it. */
export function isShownFromFile({ element }: ReadingModeContext): boolean {
    return element.closest(`${EMBED_SELECTOR}, ${PRINT_SELECTOR}`) !== null;
}

/** Whether an element shows a printed note, and not one which is embedded in it. */
export function isPrintedDocument(element: Element): boolean {
    return element.closest(EMBED_SELECTOR) === null && element.closest(PRINT_SELECTOR) !== null;
}

/**
 * Get the name of a printed note, which it can begin with. Its blocks are wrapped, unlike the
 * name and the blocks of notes which are embedded in it.
 */
export function getPrintedTitle(element: Element): Element | null {
    const first = element.firstElementChild;
    return first?.tagName === 'H1' && element.matches(DOCUMENT_SELECTOR) && isPrintedDocument(element)
        ? first
        : null;
}

/** Whether an element is what Obsidian puts around each block of a printed note. */
export function isPrintWrapper(element: Element): boolean {
    return element.tagName === 'DIV' && element.attributes.length === 0;
}

/** Put an element around a block, like Obsidian does in printed notes. */
export function wrapPrintedBlock(block: HTMLElement): HTMLElement {
    if (block.tagName === 'HR') {
        return block;
    }
    const wrapper = document.createElement('div');
    wrapper.appendChild(block);
    return wrapper;
}
