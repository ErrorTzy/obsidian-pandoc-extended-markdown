import type { OrderedListMarkerDelimiter } from '../../../shared/lists/orderedListMarkers';
import type { PandocOrderedStyle } from '../../../shared/lists/pandocListMarkers';

import { CSS_CLASSES, getFancyListClass } from '../../../core/constants';

/** What tells the markers of a list. */
export interface ExtendedListStyle {
    type: PandocOrderedStyle;
    /** The number of the first item, which examples have on their own. */
    start: number;
    /** What is around the numbers, which are always in parentheses for examples. */
    delimiter: OrderedListMarkerDelimiter;
}

const TYPE_ATTRIBUTES: Partial<Record<PandocOrderedStyle, string>> = {
    'example': '1',
    'decimal': '1',
    'upper-alpha': 'A',
    'lower-alpha': 'a',
    'upper-roman': 'I',
    'lower-roman': 'i'
};

export function createExtendedList({ type, start, delimiter }: ExtendedListStyle): HTMLOListElement {
    const list = document.createElement('ol');
    const typeAttribute = TYPE_ATTRIBUTES[type];
    if (typeAttribute) {
        list.setAttribute('type', typeAttribute);
    }
    if (type === 'example') {
        list.classList.add('example', CSS_CLASSES.EXAMPLE_LIST);
        return list;
    }
    if (typeAttribute) {
        list.classList.add(getFancyListClass(type));
    }
    if (start !== 1) {
        list.setAttribute('start', String(start));
    }
    if (delimiter !== '.') {
        list.classList.add(delimiter === ')' ? CSS_CLASSES.FANCY_LIST_PAREN : CSS_CLASSES.FANCY_LIST_TWO_PARENS);
    }
    return list;
}
