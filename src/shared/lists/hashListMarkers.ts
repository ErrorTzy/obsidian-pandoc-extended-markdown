import type { PandocBlockContainer, PandocBlockOptions, PandocContainerLine } from '../blocks/blockWalker';
import type { OrderedListMarkerStyle } from '../types/orderedListTypes';
import type { OrderedListMarker } from './pandocOrderedLists';

import { walkPandocBlocks } from '../blocks/blockWalker';
import { formatOrderedListMarker } from './orderedListMarkers';
import { readOrderedListMarker } from './pandocOrderedLists';

/** A quick check of whether a line can have an item with a `#`. */
const HASH_MARKER = /(?:^|\s)(?:\(#\)|#[.)])(?:\s|$)/;

interface CountedList {
    first: OrderedListMarker;
    itemCount: number;
}

/**
 * Get the markers which Pandoc gives to the items with a `#`, by the indexes of their lines.
 * They count within their list, and continue the style of its first marker.
 */
export function readHashMarkers(
    lines: PandocContainerLine[],
    options: PandocBlockOptions
): ReadonlyMap<number, string> {
    const markers = new Map<number, string>();
    if (!lines.some(({ text }) => HASH_MARKER.test(text))) {
        return markers;
    }
    const lists = new WeakMap<PandocBlockContainer, CountedList>();
    walkPandocBlocks(lines, options, {
        onListItem: (container, start, _end, _item, continuesList) => {
            const marker = readOrderedListMarker(container.texts[start]);
            if (!marker) {
                return;
            }
            const list = (continuesList && lists.get(container)) || { first: marker, itemCount: 0 };
            lists.set(container, list);
            if (marker.text.includes('#')) {
                markers.set(container.lines[start].line, formatMarker(list));
            }
            list.itemCount++;
        }
    });
    return markers;
}

function formatMarker({ first, itemCount }: CountedList): string {
    const [style, delimiter] = first.group.split(':');
    const shownStyle = /^(?:lower|upper)-/.test(style) ? style : 'decimal';
    return formatOrderedListMarker(
        `${shownStyle}-${delimiter}` as OrderedListMarkerStyle, first.number + itemCount);
}
