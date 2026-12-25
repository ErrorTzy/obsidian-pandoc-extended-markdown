import type { LiteralListContinuation } from '../../../shared/utils/pandocListItemContinuations';
import type { ParsedPandocListMarker } from '../../../shared/utils/pandocListMarkers';
import type { ListCorrection, ListDocument, ShownLists } from './listCorrections';
import type { NativeListKind } from './sourceLine';

import {
    escapePandocListMarker,
    getPandocContainerContent,
    parsePandocListMarker
} from '../../../shared/utils/pandocListMarkers';
import { appendListItem, getDirectListItems } from './nativeListDom';
import { parseNativeListLine } from './sourceLine';

const BLOCK_IN_ITEM = 'ul, ol, pre, blockquote, table, dl, hr, div, a.footnote-backref';

/** Lines which belong to the text of a list item, although they begin with a list marker. */
interface ItemContinuation {
    itemLine: number;
    kind: NativeListKind;
    startLine: number;
    /** What Obsidian shows as code after the list. */
    code: string;
    source: string;
    /** The next item of the list, which Obsidian shows as another list. */
    nextItemLine: number | null;
}

/**
 * Find markers with too little indentation for a list in an item, and too much for another item.
 * Obsidian ends the list there, and shows these lines as code.
 */
export function findLiteralContinuations({ analysis }: ListDocument): ListCorrection[] {
    const { literalListContinuations, sourceLines } = analysis;
    return literalListContinuations.flatMap(range => {
        const continuation = readContinuation(range, sourceLines);
        return continuation ? [{
            startLine: continuation.itemLine,
            endLine: continuation.nextItemLine ?? range.endIndex,
            find: shown => findContinuationCode(shown, continuation)
        }] : [];
    });
}

function readContinuation(
    { kind, parentIndex, startIndex, endIndex, markerIndices }: LiteralListContinuation,
    lines: string[]
): ItemContinuation | null {
    const parent = parsePandocListMarker(lines[parentIndex], true);
    const marker = parsePandocListMarker(lines[markerIndices[0]], true);
    const item = parseNativeListLine(lines[parentIndex]);
    if (kind !== 'paragraph' || !parent || !marker || !item ||
        marker.indentColumns >= parent.contentIndentColumns) {
        return null;
    }
    const contents = lines.slice(startIndex, endIndex + 1).map(getPandocContainerContent);
    return {
        itemLine: parentIndex,
        kind: item.kind,
        startLine: startIndex,
        code: contents.map(line => stripIndentColumns(line, 4)).join('\n').replace(/\n+$/, ''),
        source: contents.map((line, index) => markerIndices.includes(startIndex + index)
            ? escapePandocListMarker(line.trimStart())
            : line.trimStart()).join('\n'),
        nextItemLine: findNextItem(lines, endIndex, parent)
    };
}

function findContinuationCode(
    shown: ShownLists,
    { itemLine, kind, startLine, code, source, nextItemLine }: ItemContinuation
): ReturnType<ListCorrection['find']> {
    const { items, preview } = shown;
    const item = items.getItem(itemLine, kind);
    const list = item?.parentElement;
    const block = list && preview.getNext(list);
    if (!item || !list || block?.tagName !== 'PRE' || !shown.isFromLine(block, startLine) ||
        block.querySelector('code')?.textContent?.replace(/\n+$/, '') !== code) {
        return null;
    }
    // The list goes on after the code, unless that is another one.
    const following = preview.getNext(block);
    const nextItem = nextItemLine === null ? null : items.getItem(nextItemLine, kind);
    if (following?.matches('ul, ol') ? following.firstElementChild !== nextItem : nextItem) {
        return null;
    }
    return {
        source,
        apply: rendered => {
            const paragraph = rendered.firstElementChild;
            if (rendered.childElementCount !== 1 || paragraph?.tagName !== 'P') {
                return;
            }
            appendText(item, Array.from(paragraph.childNodes));
            block.remove();
            if (following && nextItem) {
                getDirectListItems(following).forEach(next => appendListItem(next, list, preview));
                following.remove();
            }
        }
    };
}

function findNextItem(
    lines: string[],
    endIndex: number,
    { kind, indentColumns, orderedGroup }: ParsedPandocListMarker
): number | null {
    let index = endIndex + 1;
    while (lines[index]?.trim() === '') {
        index++;
    }
    const marker = parsePandocListMarker(lines[index] ?? '', true);
    return marker?.kind === kind && marker.indentColumns === indentColumns &&
        marker.orderedGroup === orderedGroup ? index : null;
}

function appendText(item: HTMLElement, nodes: Node[]): void {
    const children = Array.from(item.children);
    const paragraph = children.find(child => child.tagName === 'P');
    const next = paragraph
        ? paragraph.querySelector(':scope > a.footnote-backref')
        : children.find(child => child.matches(BLOCK_IN_ITEM));
    const text = [document.createTextNode('\n'), ...nodes];
    if (next) {
        next.before(...text);
    } else {
        (paragraph ?? item).append(...text);
    }
}

function stripIndentColumns(line: string, count: number): string {
    let offset = 0;
    let columns = 0;
    while (columns < count && (line[offset] === ' ' || line[offset] === '\t')) {
        columns += line[offset] === ' ' ? 1 : 4 - columns % 4;
        offset++;
    }
    return columns >= count ? line.slice(offset) : line;
}
