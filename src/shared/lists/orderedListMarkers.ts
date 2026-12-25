import {
    OrderedListMarkerStyle,
    normalizeOrderedListMarkerOrder
} from '../types/orderedListTypes';
import {
    PandocExtendedMarkdownSettings,
    isSyntaxFeatureEnabled
} from '../types/settingsTypes';
import { ORDERED_MARKER } from './markerPatterns';
import { getIndentColumns } from '../blocks/indentation';
import { parseStandardListItem } from './listContext';
import { letterToNumber, numberToRoman, romanToNumber } from './numerals';

export type OrderedListMarkerDelimiter = '.' | ')' | '()';

export interface ParsedOrderedListMarker {
    indent: string;
    indentColumns: number;
    style: OrderedListMarkerStyle;
    ordinal: number;
    delimiter: OrderedListMarkerDelimiter;
    spaces: string;
    content: string;
}

/** Markers by their line, for several calls with the same lines, which must not change. */
export type ParsedMarkerCache = Map<number, ParsedOrderedListMarker | null>;

const ORDERED_LINE = new RegExp(String.raw`^(\s*)(${ORDERED_MARKER})(\s*)(.*)$`);
const DELIMITER_NAMES: Record<OrderedListMarkerDelimiter, string> = {
    '.': 'period',
    ')': 'one-paren',
    '()': 'two-parens'
};
const DECIMAL_STYLES = new Set<OrderedListMarkerStyle>([
    'decimal-period',
    'decimal-one-paren'
]);
const ROMAN_CHARS = /^[ivxlcdm]+$/i;

export function parseOrderedListMarker(
    line: string,
    lines?: string[],
    lineIndex?: number,
    cache: ParsedMarkerCache = new Map()
): ParsedOrderedListMarker | null {
    if (lineIndex !== undefined && cache.has(lineIndex)) {
        return cache.get(lineIndex) ?? null;
    }

    const match = line.match(ORDERED_LINE);
    if (!match) {
        cacheParsedMarker(cache, lineIndex, null);
        return null;
    }

    const [, indent, marker, spaces, content] = match;
    const { numeral: token, delimiter } = splitOrderedMarker(marker);
    if (spaces.length === 0 && content.length > 0) {
        cacheParsedMarker(cache, lineIndex, null);
        return null;
    }

    const standardItem = parseStandardListItem(line);
    const style = getStyleForToken(token, delimiter, indent, lines, lineIndex, cache);
    const ordinal = getOrdinalForToken(token, style);

    if (ordinal < 1) {
        cacheParsedMarker(cache, lineIndex, null);
        return null;
    }

    const parsed = {
        indent,
        indentColumns: getIndentColumns(indent),
        style,
        ordinal,
        delimiter,
        spaces: standardItem?.spaces ?? spaces,
        content: standardItem?.content ?? content
    };
    cacheParsedMarker(cache, lineIndex, parsed);
    return parsed;
}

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

export function getAvailableOrderedMarkerStyles(
    settings: Partial<PandocExtendedMarkdownSettings>
): OrderedListMarkerStyle[] {
    return normalizeOrderedListMarkerOrder(settings.orderedListMarkerOrder)
        .filter(style => DECIMAL_STYLES.has(style) ||
            isSyntaxFeatureEnabled(settings, 'enableFancyLists'));
}

function getStyleForToken(
    token: string,
    delimiter: OrderedListMarkerDelimiter,
    indent: string,
    lines: string[] | undefined,
    lineIndex: number | undefined,
    cache: ParsedMarkerCache
): OrderedListMarkerStyle {
    const suffix = DELIMITER_NAMES[delimiter];
    if (/^\d+$/.test(token)) {
        return `decimal-${suffix}` as OrderedListMarkerStyle;
    }

    const isUpper = token[0] === token[0].toUpperCase();
    const isRoman = isRomanToken(token, indent, delimiter, lines, lineIndex, cache);
    const family = isRoman ? 'roman' : 'alpha';
    const prefix = isUpper ? 'upper' : 'lower';

    return `${prefix}-${family}-${suffix}` as OrderedListMarkerStyle;
}

function cacheParsedMarker(
    cache: ParsedMarkerCache,
    lineIndex: number | undefined,
    marker: ParsedOrderedListMarker | null
): void {
    if (lineIndex !== undefined) {
        cache.set(lineIndex, marker);
    }
}

function getOrdinalForToken(token: string, style: OrderedListMarkerStyle): number {
    if (style.startsWith('decimal')) {
        return Number.parseInt(token, 10);
    }

    return style.includes('roman') ? romanToNumber(token) : letterToNumber(token);
}

/**
 * Get the letter of an item. After `z`, it stays the same, as Pandoc takes `aa.` for text, but
 * numbers the items of a list by their position.
 */
function numberToAlpha(ordinal: number, isUpperCase: boolean): string {
    const letter = String.fromCharCode('a'.charCodeAt(0) + Math.min(ordinal, 26) - 1);
    return isUpperCase ? letter.toUpperCase() : letter;
}

function isRomanToken(
    token: string,
    indent: string,
    delimiter: OrderedListMarkerDelimiter,
    lines: string[] | undefined,
    lineIndex: number | undefined,
    cache: ParsedMarkerCache
): boolean {
    if (!ROMAN_CHARS.test(token)) {
        return false;
    }

    if (token.length > 1) {
        return true;
    }

    const previousStyle = findPreviousOrderedStyleAtIndent(indent, delimiter, lines, lineIndex, cache);
    if (previousStyle) {
        return previousStyle.includes('roman');
    }

    if (/^[Ii]$/.test(token)) {
        return true;
    }

    return hasFollowingRomanEvidenceAtIndent(indent, delimiter, lines, lineIndex);
}

function findPreviousOrderedStyleAtIndent(
    indent: string,
    delimiter: OrderedListMarkerDelimiter,
    lines: string[] | undefined,
    lineIndex: number | undefined,
    cache: ParsedMarkerCache
): OrderedListMarkerStyle | null {
    if (!lines || lineIndex === undefined) {
        return null;
    }

    const targetIndentColumns = getIndentColumns(indent);
    parsePrecedingMarkers(lines, lineIndex, cache);

    for (let index = lineIndex - 1; index >= 0; index--) {
        const parsed = parseOrderedListMarker(lines[index], lines, index, cache);
        if (!parsed) {
            break;
        }

        if (parsed.indentColumns < targetIndentColumns) {
            break;
        }

        if (parsed.indent === indent && parsed.delimiter === delimiter) {
            return parsed.style;
        }
    }

    return null;
}

/** Parse a list from its start, as each marker can depend on the one before it. */
function parsePrecedingMarkers(
    lines: string[],
    lineIndex: number,
    cache: ParsedMarkerCache
): void {
    let start = lineIndex;
    while (start > 0 && !cache.has(start - 1) && ORDERED_LINE.test(lines[start - 1])) {
        start--;
    }
    for (let index = start; index < lineIndex; index++) {
        parseOrderedListMarker(lines[index], lines, index, cache);
    }
}

function hasFollowingRomanEvidenceAtIndent(
    indent: string,
    delimiter: OrderedListMarkerDelimiter,
    lines?: string[],
    lineIndex?: number
): boolean {
    if (!lines || lineIndex === undefined) {
        return false;
    }

    const targetIndentColumns = getIndentColumns(indent);

    for (let index = lineIndex + 1; index < lines.length; index++) {
        if (!lines[index].trim()) {
            break;
        }

        const match = lines[index].match(ORDERED_LINE);
        const lineIndent = match?.[1] ?? lines[index].match(/^(\s*)/)?.[1] ?? '';
        const indentColumns = getIndentColumns(lineIndent);

        if (indentColumns < targetIndentColumns) {
            break;
        }

        const marker = match && splitOrderedMarker(match[2]);
        if (indentColumns !== targetIndentColumns || marker?.delimiter !== delimiter) {
            continue;
        }

        return marker.numeral.length > 1 && ROMAN_CHARS.test(marker.numeral);
    }

    return false;
}
