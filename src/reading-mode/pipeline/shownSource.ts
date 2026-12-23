import { App, parseLinktext, resolveSubpath } from 'obsidian';

import { readFullSourceText } from './sourceText';
import { ReadingModeContext } from './types';

export const EMBED_SELECTOR = '.internal-embed';
export const PRINT_SELECTOR = '.print';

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
