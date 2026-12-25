/**
 * Parts of patterns for markers. They do not know about code, properties, or math: what a line is
 * in a document is up to `walkPandocBlocks`.
 */

/** Letters and numbers of any script, where `_` and `-` have to be followed by one. */
export const EXAMPLE_LABEL = String.raw`(?:[_-]?[\p{L}\p{N}])+`;

const ROMAN_NUMERAL = 'M*(?:CM)?D?(?:CD)?C*(?:XC)?L?(?:XL)?X*(?:IX)?V?(?:IV)?I*';

/** The number of an item in an ordered list. Pandoc only reads single letters and Roman numerals. */
export const ORDERED_NUMERAL = String.raw`(?:\d+|[A-Za-z]|(?=[IVXLCDM])${ROMAN_NUMERAL}|` +
    `(?=[ivxlcdm])${ROMAN_NUMERAL.toLowerCase()})`;

/** Text such as `p. 3`, which Pandoc takes for a page number. */
export const PAGE_NUMBER = String.raw`p\.[ \t]\d`;

/** The marker of an ordered list, so that words such as `Dr.` and `(see)` are just text. */
export const ORDERED_MARKER = createMarkerPattern(ORDERED_NUMERAL);

/** Also the markers whose numbers Pandoc counts itself: `#.`, and those of examples, such as `(@a)`. */
export const ANY_ORDERED_MARKER = createMarkerPattern(`(?:@(?:${EXAMPLE_LABEL})?|#|${ORDERED_NUMERAL})`);

function createMarkerPattern(numeral: string): string {
    return String.raw`(?:\(${numeral}\)|(?!${PAGE_NUMBER})${numeral}[.)])`;
}
