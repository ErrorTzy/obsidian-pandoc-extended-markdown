import type { OrderedListMarkerStyle } from '../types/orderedListTypes';

import { numberToRoman } from './numerals';

export type OrderedListMarkerDelimiter = '.' | ')' | '()';

export function formatOrderedListMarker(style: OrderedListMarkerStyle, ordinal: number): string {
    const delimiter = getDelimiterOfStyle(style);

    if (style.startsWith('decimal')) {
        return joinOrderedMarker(String(ordinal), delimiter);
    }

    const toNumeral = style.includes('roman') ? numberToRoman : numberToAlpha;
    return joinOrderedMarker(toNumeral(ordinal, style.startsWith('upper')), delimiter);
}

/** Split a marker such as `a.` or `(a)`. */
export function splitOrderedMarker(
    marker: string
): { numeral: string; delimiter: OrderedListMarkerDelimiter } {
    return marker.startsWith('(')
        ? { numeral: marker.slice(1, -1), delimiter: '()' }
        : { numeral: marker.slice(0, -1), delimiter: marker.endsWith(')') ? ')' : '.' };
}

function joinOrderedMarker(numeral: string, delimiter: string): string {
    return delimiter === '()' ? `(${numeral})` : `${numeral}${delimiter}`;
}

function getDelimiterOfStyle(style: OrderedListMarkerStyle): OrderedListMarkerDelimiter {
    return style.endsWith('two-parens') ? '()' : style.endsWith('one-paren') ? ')' : '.';
}

/**
 * Get the letter of an item. After `z`, it stays the same, as Pandoc takes `aa.` for text, but
 * numbers the items of a list by their position.
 */
function numberToAlpha(ordinal: number, isUpperCase: boolean): string {
    const letter = String.fromCharCode('a'.charCodeAt(0) + Math.min(ordinal, 26) - 1);
    return isUpperCase ? letter.toUpperCase() : letter;
}
