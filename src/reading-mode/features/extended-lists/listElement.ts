import type { FancyListType } from '../../../shared/types/listTypes';

import { CSS_CLASSES, getFancyListClass } from '../../../core/constants';

export type ExtendedListType = FancyListType | 'example';

/** What tells the markers of a list. */
export interface ExtendedListStyle {
    type: ExtendedListType;
    /** The number of the first item, which examples have on their own. */
    start: number;
    /** Whether a parenthesis follows the numbers, and not a period. */
    hasParen: boolean;
}

const TYPE_ATTRIBUTES: Partial<Record<ExtendedListType, string>> = {
    'example': '1',
    'decimal': '1',
    'upper-alpha': 'A',
    'lower-alpha': 'a',
    'upper-roman': 'I',
    'lower-roman': 'i'
};

export function createExtendedList({ type, start, hasParen }: ExtendedListStyle): HTMLOListElement {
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
    if (hasParen) {
        list.classList.add(CSS_CLASSES.FANCY_LIST_PAREN);
    }
    return list;
}
