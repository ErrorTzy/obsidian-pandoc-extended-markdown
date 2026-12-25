import { EXAMPLE_LABEL } from './markerPatterns';
import { isWideMarkerSpacing, parsePandocListMarker } from './pandocListMarkers';

/** The marker of an item in an ordered list. */
export interface OrderedListMarker {
    text: string;
    /** The style and delimiter of the marker on its own, as others can continue its list too. */
    group: string;
    number: number;
    /** The label of an example, which is empty without one. Others have none. */
    label: string | null;
    /** Whether the marker could follow uppercase ones, which need more space after them. */
    hasWideSpacing: boolean;
}

/** An ordered list, as far as Pandoc has read it. */
export interface OpenOrderedList {
    first: OrderedListMarker;
    /** Where another item would continue the list. */
    nextLine: number;
}

/** The label of the first example in a document, which is the only one with the number one. */
export interface FirstExample {
    label: string | null;
}

const NATIVE_MARKER = /^\d+[.)]$/;
/** The space before content, if there is some. */
const SPACING = /^\s+(?=\S)/;
const EXAMPLE_MARKER = new RegExp(String.raw`^\(?@((?:${EXAMPLE_LABEL})?)`, 'u');
const UPPERCASE_WITH_PERIOD = /^upper-\w+:period$/;
/** The numbers which continue a list, by its style. */
const NUMERALS: Record<string, RegExp> = {
    'default': /^\d+$/,
    'decimal': /^\d+$/,
    'example': /^@/,
    'lower-alpha': /^[a-z]$/,
    'upper-alpha': /^[A-Z]$/,
    'lower-roman': /^[ivxlcdm]+$/,
    'upper-roman': /^[IVXLCDM]+$/
};

export function readOrderedListMarker(line: string): OrderedListMarker | null {
    const marker = parsePandocListMarker(line, false);
    if (marker?.kind !== 'ordered' || !marker.orderedGroup) {
        return null;
    }
    const text = line.slice(marker.markerStart, marker.markerEnd);
    return {
        text,
        group: marker.orderedGroup,
        number: marker.orderedStartNumber ?? 1,
        label: text.match(EXAMPLE_MARKER)?.[1] ?? null,
        hasWideSpacing: isWideMarkerSpacing(line.slice(marker.markerEnd).match(SPACING)?.[0] ?? '')
    };
}

/** Whether Obsidian knows a marker too. */
export function isNativeOrderedMarker({ text }: OrderedListMarker): boolean {
    return NATIVE_MARKER.test(text);
}

/** Whether an item with a marker belongs to a list. */
export function continuesOrderedList(
    list: OpenOrderedList | undefined,
    { text, hasWideSpacing }: OrderedListMarker,
    line: number
): boolean {
    if (list?.nextLine !== line) {
        return false;
    }
    const { first } = list;
    const [style] = first.group.split(':');
    const hasSameDelimiter = text.startsWith('(') === first.text.startsWith('(') &&
        text.endsWith(')') === first.text.endsWith(')');
    const numeral = text.replace(/^\(|[.)]$/g, '');
    if (numeral === '#') {
        return hasSameDelimiter && (hasWideSpacing || !UPPERCASE_WITH_PERIOD.test(first.group));
    }
    return hasSameDelimiter && NUMERALS[style]?.test(numeral) === true;
}

/**
 * Whether Pandoc also accepts a list in a list item, where it has to start with the number one.
 * Obsidian shows its own lists with any number.
 */
export function canStartNestedList(marker: OrderedListMarker, firstExample: FirstExample): boolean {
    const { label, number } = marker;
    if (label !== null) {
        return firstExample.label === null || (label !== '' && label === firstExample.label);
    }
    return number === 1 || isNativeOrderedMarker(marker);
}
