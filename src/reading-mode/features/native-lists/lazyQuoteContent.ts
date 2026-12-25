import type { ListChange, ListCorrection, ListDocument, ShownLists } from './listCorrections';

import {
    getBlockQuoteDepth,
    getFenceOpening,
    isFenceClosing
} from '../../../shared/utils/pandocBlockBoundaries';
import {
    escapePandocListMarker,
    isPandocThematicBreak,
    parsePandocListMarker
} from '../../../shared/utils/pandocListMarkers';
import { getElementNodes } from '../../utils/domUtils';
import { getSectionContent } from '../../utils/sectionContent';
import { QUOTE_SELECTOR, getQuoteBlock } from './nativeListDom';
import { getRenderableSourceLineIndices, parseNativeListLine, stripBlockQuotePrefix } from './sourceLine';

const INDENTED_CODE = /^[ \t]{4,}/;
const LAST_TEXT = ':scope > p:last-child, li:last-child > p:last-child, li:last-child:not(:has(> p))';

interface SourceQuote {
    startLine: number;
    endLine: number;
    depth: number;
}

/** Lines with fewer `>` than their quote. */
interface LazyLines {
    startLine: number;
    endLine: number;
    /** Show these lines in the quote. Returns null if the element after it does not show them. */
    find(block: HTMLElement, quote: HTMLElement): ListChange | null;
}

/**
 * Find the lines after a quote which Pandoc reads as part of it, and Obsidian as another block:
 * code with `~~~`, rules like `***`, and lines with an indentation of four spaces.
 */
export function findLazyQuoteContent(document: ListDocument): ListCorrection[] {
    return findQuotes(document.lines, document.isStrict).flatMap(quote =>
        findLazyLines(quote, document).map(lazyLines => ({
            startLine: quote.startLine,
            endLine: lazyLines.endLine,
            find: shown => {
                const element = findQuoteElement(quote, document.lines, shown);
                const block = element && shown.preview.getNext(getQuoteBlock(element));
                return element && block && shown.isFromLine(block, lazyLines.startLine)
                    ? lazyLines.find(block, element)
                    : null;
            }
        })));
}

/** Find the quotes along with the lines after them which Pandoc reads as part of them. */
function findQuotes(lines: string[], isStrict: boolean): SourceQuote[] {
    const quotes: SourceQuote[] = [];
    const visibleLines = getRenderableSourceLineIndices(lines);
    let isInListItem = false;
    for (let index = 0; index < lines.length; index++) {
        if (!visibleLines.has(index)) {
            continue;
        }
        const depth = getBlockQuoteDepth(lines[index]);
        if (!depth || isInListItem) {
            isInListItem = lines[index].trim() !== '' &&
                (isInListItem || parsePandocListMarker(lines[index], false) !== null);
            continue;
        }
        const startLine = index;
        index = findQuoteEnd(lines, startLine, depth, isStrict);
        quotes.push({ startLine, endLine: index, depth });
    }
    return quotes;
}

function findQuoteEnd(lines: string[], startLine: number, depth: number, isStrict: boolean): number {
    let endLine = startLine;
    let fence: ReturnType<typeof getFenceOpening> = null;
    while (lines[endLine + 1]?.trim()) {
        const next = lines[endLine + 1];
        const content = stripBlockQuotePrefix(next);
        if (fence) {
            fence = isFenceClosing(content, fence) ? null : fence;
        } else {
            fence = getFenceOpening(lines, endLine + 1, content);
            const endsQuote = /^ {0,3}(?:=+|-+)[ \t]*$/.test(content) || fence?.character === '`' ||
                (!isStrict && parsePandocListMarker(next, false) !== null);
            if (endsQuote && getBlockQuoteDepth(next) < depth) {
                break;
            }
        }
        endLine++;
    }
    return endLine;
}

function findLazyLines(
    { startLine, endLine, depth }: SourceQuote,
    { lines, analysis: { invalidLines } }: ListDocument
): LazyLines[] {
    const found: LazyLines[] = [];
    for (let index = startLine + 1; index <= endLine; index++) {
        if (getBlockQuoteDepth(lines[index]) >= depth) {
            continue;
        }
        const content = stripBlockQuotePrefix(lines[index]);
        const next = INDENTED_CODE.test(content)
            ? readIndentedLines(index, endLine, lines, invalidLines)
            : getFenceOpening(lines, index, content)?.character === '~'
                ? readFencedCode(index, endLine, lines)
                : isPandocThematicBreak(content) && !content.includes('-')
                    ? readRule(index, content)
                    : null;
        if (next) {
            found.push(next);
            index = next.endLine;
        }
    }
    return found;
}

/** A rule belongs to the text before it. */
function readRule(line: number, content: string): LazyLines {
    return {
        startLine: line,
        endLine: line,
        find: (block, quote) => {
            const text = quote.querySelector(LAST_TEXT);
            return block.tagName !== 'HR' || !text ? null : {
                apply: () => {
                    text.append(`\n${content.trim()}`);
                    block.remove();
                }
            };
        }
    };
}

function readFencedCode(startLine: number, quoteEnd: number, lines: string[]): LazyLines {
    const fence = getFenceOpening(lines, startLine, stripBlockQuotePrefix(lines[startLine]));
    let endLine = startLine + 1;
    while (fence && endLine <= quoteEnd && !isFenceClosing(stripBlockQuotePrefix(lines[endLine]), fence)) {
        endLine++;
    }
    const code = lines.slice(startLine + 1, endLine).map(stripBlockQuotePrefix);
    return {
        startLine,
        endLine,
        find: (block, quote) => isCode(block, code) ? { apply: () => quote.append(block) } : null
    };
}

/** Pandoc ignores the indentation of these lines. */
function readIndentedLines(
    startLine: number,
    quoteEnd: number,
    lines: string[],
    invalidLines: ReadonlySet<number>
): LazyLines {
    let endLine = startLine;
    while (endLine < quoteEnd && /^[ \t]{4,}\S/.test(lines[endLine + 1])) {
        endLine++;
    }
    const code = lines.slice(startLine, endLine + 1).map(line => line.replace(/^(?: {4}|\t)/, ''));
    const source = code.map((line, index) => invalidLines.has(startLine + index)
        ? escapePandocListMarker(line.trimStart())
        : line.trimStart()).join('\n');
    return {
        startLine,
        endLine,
        find: (block, quote) => !isCode(block, code) ? null : {
            source,
            apply: rendered => {
                appendContent(quote, rendered);
                block.remove();
            }
        }
    };
}

function isCode(block: HTMLElement, lines: readonly string[]): boolean {
    return block.tagName === 'PRE' &&
        block.querySelector('code')?.textContent?.replace(/\n$/, '') === lines.join('\n').replace(/\n$/, '');
}

/** Append content to a quote, whose last text or list goes on with it. */
function appendContent(quote: HTMLElement, rendered: HTMLElement): void {
    const first = rendered.firstElementChild;
    const last = first?.tagName === 'P' ? quote.querySelector(LAST_TEXT) : quote.lastElementChild;
    if (first?.tagName === 'P' ? last : first?.matches('ul, ol') && last?.tagName === first.tagName) {
        last?.append('\n', ...Array.from(first?.childNodes ?? []));
        first?.remove();
    }
    quote.append(...Array.from(rendered.childNodes));
}

function findQuoteElement(
    { startLine, depth }: SourceQuote,
    lines: string[],
    { items, preview }: ShownLists
): HTMLElement | null {
    const listItem = parseNativeListLine(lines[startLine]);
    const item = listItem && items.getItem(startLine, listItem.kind);
    if (item) {
        return item.closest(QUOTE_SELECTOR);
    }
    const section = preview.find(startLine, startLine).sections
        .find(candidate => preview.getPosition(candidate)?.lineStart === startLine);
    let quote = section ? toQuote(getElementNodes(getSectionContent(section))[0]) : null;
    for (let level = 1; quote && level < depth; level++) {
        quote = toQuote(quote.firstElementChild);
    }
    return quote;
}

function toQuote(element: Element | null | undefined): HTMLElement | null {
    return element?.matches('.callout')
        ? element.querySelector<HTMLElement>(':scope > .callout-content')
        : element?.tagName === 'BLOCKQUOTE' ? element as HTMLElement : null;
}
