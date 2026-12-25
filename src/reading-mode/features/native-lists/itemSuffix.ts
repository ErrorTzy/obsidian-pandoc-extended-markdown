import type { ListDocument, ShownLists } from './listCorrections';

import { getBlockQuoteDepth } from '../../../shared/utils/pandocBlockBoundaries';
import { parsePandocListMarker } from '../../../shared/utils/pandocListMarkers';
import { getDirectListItems } from './nativeListDom';
import { parseNativeListLine } from './sourceLine';

const BLOCK = 'ul, ol, blockquote, pre, p, table, dl, hr, div';
const BACK_REFERENCE = 'a.footnote-backref';

/** The blocks after a blank line in an item, which Pandoc reads as blocks on their own. */
export interface ItemSuffix {
    blocks: HTMLElement[];
    /** Whether the last block is a list which goes on with the next item. */
    isInListOfNextItem: boolean;
}

/** Lines of an item whose text is part of a paragraph. */
interface ItemLines {
    startLine: number;
    paragraphEnd: number;
    endLine: number;
}

/** Find what follows in an item after the paragraph. Returns null if that is not only lists and quotes. */
export function findItemSuffix(
    item: HTMLElement,
    itemLines: ItemLines,
    { analysis: { invalidLines, sourceLines: lines } }: ListDocument,
    { items }: ShownLists
): ItemSuffix | null {
    const { endLine, paragraphEnd } = itemLines;
    let suffixLine = paragraphEnd + 1;
    while (suffixLine <= endLine && !lines[suffixLine].trim()) {
        suffixLine++;
    }
    if (suffixLine > endLine || invalidLines.has(suffixLine)) {
        return null;
    }
    const listItem = parseNativeListLine(lines[suffixLine]);
    let block: HTMLElement | null | undefined;
    if (listItem) {
        const first = items.getItem(suffixLine, listItem.kind);
        // The list can have earlier items, which are part of the paragraph.
        block = first?.previousElementSibling ? null : first?.parentElement;
    } else {
        const isQuoted = (line: string): boolean =>
            getBlockQuoteDepth(line) > getBlockQuoteDepth(lines[itemLines.startLine]);
        // Another quote directly after the text of the item is part of the paragraph.
        const hasOther = lines.slice(itemLines.startLine + 1, paragraphEnd + 1).some(isQuoted);
        block = isQuoted(lines[suffixLine])
            ? item.querySelectorAll<HTMLElement>(':scope > blockquote')[hasOther ? 1 : 0]
            : null;
    }
    const blocks = block && item.contains(block) ? readBlocksFrom(block, item) : null;
    return blocks && {
        blocks,
        isInListOfNextItem: hasSameList(suffixLine, itemLines, lines)
    };
}

/** Take the blocks out of an item, so that the rest of the item can be removed. */
export function promoteSuffix({ blocks, isInListOfNextItem }: ItemSuffix, item: HTMLElement): void {
    const list = item.parentElement as HTMLElement;
    const items = getDirectListItems(list);
    const nextItems = items.slice(items.indexOf(item as HTMLLIElement) + 1);
    const lastBlock = blocks[blocks.length - 1];
    if (nextItems.length > 0 && !(isInListOfNextItem && lastBlock.tagName === list.tagName)) {
        list.before(...blocks);
        return;
    }
    lastBlock.append(...nextItems);
    list.after(...blocks);
}

function readBlocksFrom(element: HTMLElement, item: HTMLElement): HTMLElement[] | null {
    let first = element;
    while (first.parentElement && first.parentElement !== item) {
        first = first.parentElement;
    }
    const nodes = Array.from(item.childNodes);
    const blocks: HTMLElement[] = [];
    for (const node of nodes.slice(nodes.indexOf(first))) {
        const block = node.nodeType === Node.ELEMENT_NODE ? node as HTMLElement : null;
        if (block?.matches(BLOCK)) {
            blocks.push(block);
        } else if (!block?.matches(BACK_REFERENCE) && node.textContent?.trim()) {
            return null;
        }
    }
    return blocks;
}

/** Whether the last outer list in some lines goes on with the item after them. */
function hasSameList(
    suffixLine: number,
    { startLine, endLine }: ItemLines,
    lines: readonly string[]
): boolean {
    const depth = getBlockQuoteDepth(lines[suffixLine]);
    const markers = lines.slice(suffixLine, endLine + 1).flatMap(line => {
        const marker = parsePandocListMarker(line, true);
        return marker && marker.kind !== 'definition' && getBlockQuoteDepth(line) === depth ? [marker] : [];
    });
    const indent = Math.min(...markers.map(({ indentColumns }) => indentColumns));
    const last = markers.filter(({ indentColumns }) => indentColumns === indent).pop();
    let nextLine = endLine + 1;
    while (lines[nextLine]?.trim() === '') {
        nextLine++;
    }
    const next = parsePandocListMarker(lines[nextLine] ?? '', true);
    return last !== undefined && last.kind === next?.kind && last.orderedGroup === next.orderedGroup &&
        next.indentColumns === parsePandocListMarker(lines[startLine], true)?.indentColumns &&
        getBlockQuoteDepth(lines[nextLine]) === getBlockQuoteDepth(lines[startLine]);
}
