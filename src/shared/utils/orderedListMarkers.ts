import {
    OrderedListMarkerStyle,
    normalizeOrderedListMarkerOrder
} from '../types/orderedListTypes';
import {
    PandocExtendedMarkdownSettings,
    isSyntaxFeatureEnabled
} from '../types/settingsTypes';
import { PARENTHESIZED_MARKER } from '../patterns';
import { getListIndentColumns, parseStandardListItem } from './listContext';
import { intToRoman, letterToNumber, romanToInt } from './listHelpers';

export type OrderedListMarkerDelimiter = '.' | ')' | '()';
export type OrderedListOwnership = 'native' | 'extended' | 'bridge';

export interface ParsedOrderedListMarker {
    indent: string;
    indentColumns: number;
    style: OrderedListMarkerStyle;
    ordinal: number;
    delimiter: OrderedListMarkerDelimiter;
    spaces: string;
    content: string;
}

export interface ResolvedOrderedListItem extends ParsedOrderedListMarker {
    lineIndex: number;
    markerText: string;
    styleId: OrderedListMarkerStyle;
    ownership: OrderedListOwnership;
    parentLineIndex?: number;
}

/** Markers by their line, for several calls with the same lines, which must not change. */
export type ParsedMarkerCache = Map<number, ParsedOrderedListMarker | null>;

interface ListAncestor {
    indentColumns: number;
    lineIndex: number;
    ownership: OrderedListOwnership;
}

const ORDERED_LINE = new RegExp(
    String.raw`^(\s*)(${PARENTHESIZED_MARKER}|(?:\d+|[A-Za-z]+)[.)])(\s*)(.*)$`);
const DELIMITER_NAMES: Record<OrderedListMarkerDelimiter, string> = {
    '.': 'period',
    ')': 'one-paren',
    '()': 'two-parens'
};
const DECIMAL_STYLES = new Set<OrderedListMarkerStyle>([
    'decimal-period',
    'decimal-one-paren'
]);
const ROMAN_NUMERAL = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i;
const ROMAN_CHARS = /^[ivxlcdm]+$/i;

export function getIndentColumns(indent: string): number {
    return getListIndentColumns(indent);
}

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

    const toNumeral = style.includes('roman') ? intToRoman : numberToAlpha;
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

export function joinOrderedMarker(numeral: string, delimiter: string): string {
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

export function isOrderedMarkerStyleAvailable(
    style: OrderedListMarkerStyle,
    settings: Partial<PandocExtendedMarkdownSettings>
): boolean {
    return DECIMAL_STYLES.has(style) || isSyntaxFeatureEnabled(settings, 'enableFancyLists');
}

export function resolveOrderedListItem(
    lines: string[],
    lineIndex: number,
    settings: Partial<PandocExtendedMarkdownSettings> = {}
): ResolvedOrderedListItem | null {
    return resolveOrderedListItems(lines, settings).find(item => item.lineIndex === lineIndex) ?? null;
}

export function resolveOrderedListLine(
    line: string,
    lines?: string[],
    lineIndex?: number,
    settings: Partial<PandocExtendedMarkdownSettings> = {}
): ResolvedOrderedListItem | null {
    if (lines && lineIndex !== undefined) {
        return resolveOrderedListItem(lines, lineIndex, settings);
    }

    const parsed = parseOrderedListMarker(line);
    return parsed ? createResolvedItem(parsed, 0, undefined, settings) : null;
}

export function resolveOrderedListItems(
    lines: string[],
    settings: Partial<PandocExtendedMarkdownSettings> = {}
): ResolvedOrderedListItem[] {
    const items: ResolvedOrderedListItem[] = [];
    const stack: ListAncestor[] = [];
    const parsedMarkerCache: ParsedMarkerCache = new Map();

    lines.forEach((line, lineIndex) => {
        if (!line.trim()) {
            stack.length = 0;
            return;
        }

        const parsed = parseOrderedListMarker(line, lines, lineIndex, parsedMarkerCache);
        const standardItem = parseStandardListItem(line);
        const indentColumns = standardItem?.indentColumns ??
            parsed?.indentColumns ??
            getIndentColumns(line.match(/^(\s*)/)?.[1] ?? '');

        while (stack.length > 0 && stack[stack.length - 1].indentColumns >= indentColumns) {
            stack.pop();
        }

        if (!standardItem) {
            if (indentColumns === 0) {
                stack.length = 0;
            }
            return;
        }

        const parent = stack[stack.length - 1];
        if (!parsed) {
            stack.push({
                indentColumns,
                lineIndex,
                ownership: resolveUnorderedOwnership(settings)
            });
            return;
        }

        const item = createResolvedItem(parsed, lineIndex, parent, settings);
        items.push(item);
        stack.push(item);
    });

    return items;
}

export function isPluginOwnedOrderedListItem(item: ResolvedOrderedListItem): boolean {
    return item.ownership === 'extended' || item.ownership === 'bridge';
}

function createResolvedItem(
    parsed: ParsedOrderedListMarker,
    lineIndex: number,
    parent: ListAncestor | undefined,
    settings: Partial<PandocExtendedMarkdownSettings>
): ResolvedOrderedListItem {
    const ownership = resolveOwnership(parsed.style, parent, settings);

    return {
        ...parsed,
        lineIndex,
        markerText: formatOrderedListMarker(parsed.style, parsed.ordinal),
        styleId: parsed.style,
        ownership,
        parentLineIndex: parent?.lineIndex
    };
}

function resolveOwnership(
    style: OrderedListMarkerStyle,
    parent: ListAncestor | undefined,
    settings: Partial<PandocExtendedMarkdownSettings>
): OrderedListOwnership {
    if (style === 'decimal-period') {
        return parent && parent.ownership !== 'native' ? 'bridge' : 'native';
    }

    if (isOrderedMarkerStyleAvailable(style, settings)) {
        return 'extended';
    }

    return 'native';
}

function resolveUnorderedOwnership(
    settings: Partial<PandocExtendedMarkdownSettings>
): OrderedListOwnership {
    return isSyntaxFeatureEnabled(settings, 'enableUnorderedListMarkerStyles') ||
        isSyntaxFeatureEnabled(settings, 'enableUnorderedListMarkerCycling')
        ? 'extended'
        : 'native';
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

    if (style.includes('roman')) {
        return romanToInt(token);
    }

    return token.split('').reduce((value, character) => {
        return value * 26 + letterToNumber(character);
    }, 0);
}

function numberToAlpha(ordinal: number, isUpperCase: boolean): string {
    let value = ordinal;
    let result = '';

    while (value > 0) {
        value -= 1;
        result = String.fromCharCode('A'.charCodeAt(0) + (value % 26)) + result;
        value = Math.floor(value / 26);
    }

    return isUpperCase ? result : result.toLowerCase();
}

function isRomanToken(
    token: string,
    indent: string,
    delimiter: OrderedListMarkerDelimiter,
    lines: string[] | undefined,
    lineIndex: number | undefined,
    cache: ParsedMarkerCache
): boolean {
    const previousStyle = findPreviousOrderedStyleAtIndent(indent, delimiter, lines, lineIndex, cache);
    if (previousStyle) {
        return previousStyle.includes('roman');
    }

    if (!ROMAN_CHARS.test(token)) {
        return false;
    }

    if (token.length > 1) {
        return ROMAN_NUMERAL.test(token);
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

        const token = marker.numeral;
        if (!ROMAN_CHARS.test(token)) {
            return false;
        }

        return token.length > 1 && ROMAN_NUMERAL.test(token);
    }

    return false;
}
