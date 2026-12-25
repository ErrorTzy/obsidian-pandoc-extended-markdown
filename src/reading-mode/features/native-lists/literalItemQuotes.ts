import type { ListCorrection, ListDocument, ShownLists } from './listCorrections';
import type { NativeListKind } from './sourceLine';

import { ListBlockValidator } from '../../../shared/utils/listBlockValidator';
import { getBlockQuoteDepth, stripBlockQuoteDepth } from '../../../shared/utils/pandocBlockBoundaries';
import {
    escapeExcessBlockQuoteMarkers,
    getRenderableNativeListLineIndices,
    parseNativeListLine
} from './sourceLine';

/** Items whose quote was changed. If they have more quotes, those were after a blank line. */
const correctedItems = new WeakSet<HTMLElement>();

/** Find quotes directly after the text of a list item. For Pandoc, their `>` is part of the text. */
export function findLiteralItemQuotes({ lines, analysis: { invalidLines } }: ListDocument): ListCorrection[] {
    return Array.from(getRenderableNativeListLineIndices(lines)).flatMap(itemLine => {
        const depth = getBlockQuoteDepth(lines[itemLine]);
        const item = parseNativeListLine(lines[itemLine]);
        if (!item || invalidLines.has(itemLine) || getBlockQuoteDepth(lines[itemLine + 1] ?? '') <= depth) {
            return [];
        }
        let endLine = itemLine + 1;
        while (lines[endLine + 1]?.trim() && !ListBlockValidator.isListItemForValidation(lines[endLine + 1])) {
            endLine++;
        }
        const source = lines.slice(itemLine + 1, endLine + 1)
            .map(line => stripBlockQuoteDepth(escapeExcessBlockQuoteMarkers(line.trimStart(), depth), depth))
            .join('\n');
        return [{
            startLine: itemLine,
            endLine,
            find: shown => findQuoteText(shown, itemLine, item.kind, source)
        }];
    });
}

function findQuoteText(
    { items }: ShownLists,
    itemLine: number,
    kind: NativeListKind,
    source: string
): ReturnType<ListCorrection['find']> {
    const item = items.getItem(itemLine, kind);
    const quote = item?.querySelector(':scope > blockquote');
    if (!item || !quote || correctedItems.has(item) || !isParagraph(quote)) {
        return null;
    }
    return {
        source,
        apply: rendered => {
            const paragraph = rendered.firstElementChild;
            if (!paragraph || !isParagraph(rendered)) {
                return;
            }
            correctedItems.add(item);
            const text = [document.createTextNode('\n'), ...Array.from(paragraph.childNodes)];
            const itemText = quote.previousElementSibling;
            if (itemText?.matches('p')) {
                itemText.append(...text);
                quote.remove();
            } else {
                quote.replaceWith(...text);
            }
        }
    };
}

function isParagraph(content: Element): boolean {
    return content.childElementCount === 1 && content.firstElementChild?.tagName === 'P';
}
