import type { ListCorrection, ListDocument, ShownLists } from './listCorrections';
import type { ParsedNativeListLine } from './sourceLine';

import {
    getBlockQuoteDepth,
    getFenceOpening,
    isFenceClosing
} from '../../../shared/utils/pandocBlockBoundaries';
import { QUOTE_SELECTOR, getDirectListItems, moveListItem } from './nativeListDom';
import {
    getRenderableNativeListLineIndices,
    parseNativeListLine,
    stripBlockQuotePrefix
} from './sourceLine';

/** A list item which Pandoc reads as part of the quote before it, although it has fewer `>`. */
interface LazyListItem extends Pick<ParsedNativeListLine, 'kind'> {
    line: number;
    quoteLine: number;
    quoteDepth: number;
}

/** Find the items which belong to the quote before them. Others only do so with blank lines. */
export function findLazyListItems({ lines, analysis, isStrict }: ListDocument): ListCorrection[] {
    return !isStrict ? [] : readLazyListItems(lines, analysis.invalidLines).map(item => ({
        startLine: item.quoteLine,
        endLine: item.line,
        find: shown => findMovedItem(shown, item)
    }));
}

function readLazyListItems(lines: string[], invalidLines: ReadonlySet<number>): LazyListItem[] {
    const listLines = getRenderableNativeListLineIndices(lines);
    const items: LazyListItem[] = [];
    let quoteDepth = 0;
    let quoteLine = 0;
    let fence: ReturnType<typeof getFenceOpening> = null;

    lines.forEach((line, index) => {
        const content = stripBlockQuotePrefix(line);
        const explicitDepth = getBlockQuoteDepth(line);
        if (fence) {
            fence = isFenceClosing(content, fence) ? null : fence;
            return;
        }
        fence = getFenceOpening(lines, index, content);
        if (fence?.character === '`' || !line.trim() || /^ {0,3}(?:=+|-+)[ \t]*$/.test(content)) {
            quoteDepth = Math.min(quoteDepth, explicitDepth);
        }
        if (fence) {
            return;
        }
        if (explicitDepth > quoteDepth) {
            quoteLine = quoteDepth === 0 ? index : quoteLine;
            quoteDepth = explicitDepth;
        }
        const parsed = listLines.has(index) ? parseNativeListLine(line) : null;
        if (parsed && explicitDepth < quoteDepth && !invalidLines.has(index)) {
            items.push({ line: index, kind: parsed.kind, quoteDepth, quoteLine });
        }
    });
    return items;
}

function findMovedItem(
    { items, preview }: ShownLists,
    { line, kind, quoteDepth }: LazyListItem
): ReturnType<ListCorrection['find']> {
    const item = items.getItem(line, kind);
    if (!item) {
        return null;
    }
    const topList = getTopList(item);
    const parent = topList.parentElement as HTMLElement;
    // An earlier item can have taken this one with it, whose indentation has no meaning there.
    const quote = getQuoteDepth(parent) === quoteDepth
        ? parent
        : getDirectListItems(topList)[0] === item
            ? findLastQuote(preview.getPrevious(topList), quoteDepth)
            : null;
    return quote && item.parentElement?.parentElement !== quote
        ? { apply: () => moveListItem(item, quote, preview) }
        : null;
}

/** Get the last quote with some depth in an element. */
function findLastQuote(element: HTMLElement | null, depth: number): HTMLElement | null {
    const quotes = element
        ? [element, ...Array.from(element.querySelectorAll<HTMLElement>(QUOTE_SELECTOR))]
        : [];
    return quotes.reverse().find(quote =>
        quote.matches(QUOTE_SELECTOR) && getQuoteDepth(quote) === depth) ?? null;
}

/** Get the depth of a quote, or 0 for other elements. */
function getQuoteDepth(element: HTMLElement): number {
    let depth = 0;
    let current = element.matches(QUOTE_SELECTOR) ? element : null;
    // An embedded note can be in a quote itself.
    while (current && !current.matches('.markdown-preview-section')) {
        depth += current.matches(QUOTE_SELECTOR) ? 1 : 0;
        current = current.parentElement;
    }
    return depth;
}

function getTopList(item: HTMLElement): HTMLElement {
    let list = item.parentElement as HTMLElement;
    while (list.parentElement?.tagName === 'LI') {
        list = list.parentElement.parentElement as HTMLElement;
    }
    return list;
}
