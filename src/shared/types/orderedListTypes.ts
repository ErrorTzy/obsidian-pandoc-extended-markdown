/** Pandoc also knows markers with two parentheses, which Tab does not cycle through. */
export type OrderedListMarkerStyle =
    | CycledOrderedListMarkerStyle
    | 'decimal-two-parens'
    | 'lower-alpha-two-parens'
    | 'lower-roman-two-parens'
    | 'upper-alpha-two-parens'
    | 'upper-roman-two-parens';

type CycledOrderedListMarkerStyle =
    | 'decimal-period'
    | 'decimal-one-paren'
    | 'lower-alpha-period'
    | 'lower-alpha-one-paren'
    | 'lower-roman-period'
    | 'lower-roman-one-paren'
    | 'upper-alpha-period'
    | 'upper-alpha-one-paren'
    | 'upper-roman-period'
    | 'upper-roman-one-paren';

export interface OrderedListMarkerStyleInfo {
    id: OrderedListMarkerStyle;
    displayName: string;
    marker: string;
}

export const ORDERED_LIST_MARKER_STYLES: OrderedListMarkerStyleInfo[] = [
    {
        id: 'decimal-period',
        displayName: 'Decimal period',
        marker: '1.'
    },
    {
        id: 'lower-alpha-period',
        displayName: 'Lowercase letters period',
        marker: 'a.'
    },
    {
        id: 'lower-roman-period',
        displayName: 'Lowercase roman numerals period',
        marker: 'i.'
    },
    {
        id: 'upper-alpha-period',
        displayName: 'Uppercase letters period',
        marker: 'A.'
    },
    {
        id: 'upper-roman-period',
        displayName: 'Uppercase roman numerals period',
        marker: 'I.'
    },
    {
        id: 'decimal-one-paren',
        displayName: 'Decimal parenthesis',
        marker: '1)'
    },
    {
        id: 'lower-alpha-one-paren',
        displayName: 'Lowercase letters parenthesis',
        marker: 'a)'
    },
    {
        id: 'lower-roman-one-paren',
        displayName: 'Lowercase roman numerals parenthesis',
        marker: 'i)'
    },
    {
        id: 'upper-alpha-one-paren',
        displayName: 'Uppercase letters parenthesis',
        marker: 'A)'
    },
    {
        id: 'upper-roman-one-paren',
        displayName: 'Uppercase roman numerals parenthesis',
        marker: 'I)'
    }
];

export const DEFAULT_ORDERED_LIST_MARKER_ORDER: OrderedListMarkerStyle[] =
    ORDERED_LIST_MARKER_STYLES.map(style => style.id);

const ORDERED_LIST_MARKER_STYLE_IDS = new Set<OrderedListMarkerStyle>(
    DEFAULT_ORDERED_LIST_MARKER_ORDER
);

export function normalizeOrderedListMarkerOrder(
    order?: readonly string[]
): OrderedListMarkerStyle[] {
    const sourceOrder = order ?? DEFAULT_ORDERED_LIST_MARKER_ORDER;
    const normalizedOrder = sourceOrder.filter(
        (style): style is OrderedListMarkerStyle =>
            ORDERED_LIST_MARKER_STYLE_IDS.has(style as OrderedListMarkerStyle)
    );

    return normalizedOrder.length > 0
        ? [...normalizedOrder]
        : [...DEFAULT_ORDERED_LIST_MARKER_ORDER];
}
