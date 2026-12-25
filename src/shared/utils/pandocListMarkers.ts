import { EXAMPLE_LABEL, ORDERED_NUMERAL, PAGE_NUMBER } from '../patterns';
import { letterToNumber, romanToNumber } from './numerals';
import { getIndentColumns } from './orderedListMarkers';

export type PandocListMarkerKind = 'bullet' | 'ordered' | 'definition';

export interface ParsedPandocListMarker {
    kind: PandocListMarkerKind;
    indentColumns: number;
    contentIndentColumns: number;
    markerStart: number;
    markerEnd: number;
    /** False for markers such as `A. x`, which need another space, as they could be initials. */
    hasValidMarkerSpacing: boolean;
    orderedStartNumber?: number;
    orderedGroup?: string;
}

interface ParsedOrderedMarker {
    delimiter: 'period' | 'one-paren' | 'two-parens';
    style: 'decimal' | 'example' | 'default' | 'lower-alpha' |
        'lower-roman' | 'upper-alpha' | 'upper-roman';
    number: number;
}

const UNORDERED_LIST_MARKER = /^([ \t]*)([-+*])(?:([ \t]+)|$)/;
const NUMERAL = `(?:@(?:${EXAMPLE_LABEL})?|#|${ORDERED_NUMERAL})`;
const ORDERED_LIST_MARKER = new RegExp(
    String.raw`^([ \t]*)(\(${NUMERAL}\)|(?!${PAGE_NUMBER})${NUMERAL}[.)])([ \t]+|$)`, 'u');
const THEMATIC_BREAK = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const DEFINITION_LIST_MARKER = /^([ \t]*)[:~]([ \t]+|$)/;
const AMBIGUOUS_UPPER_ROMAN_VALUES = new Set([1, 5, 10, 50, 100, 500, 1000]);

export function parsePandocListMarker(
    line: string,
    allowNested: boolean
): ParsedPandocListMarker | null {
    const { content, offset } = splitContainerPrefix(line);
    const unordered = parseUnorderedMarker(content, offset, allowNested);
    if (unordered) {
        return unordered;
    }

    const ordered = parseOrderedMarker(content, offset, allowNested);
    if (ordered) {
        return ordered;
    }

    return parseDefinitionMarker(content, offset, allowNested);
}

export function escapePandocListMarker(line: string): string {
    const marker = parsePandocListMarker(line, true);
    if (!marker) {
        return line;
    }

    const markerText = line.slice(marker.markerStart, marker.markerEnd);
    const escapeOffset = /^[A-Za-z0-9]+[.)]$/.test(markerText)
        ? markerText.length - 1
        : 0;
    return line.slice(0, marker.markerStart + escapeOffset) + '\\' +
        line.slice(marker.markerStart + escapeOffset);
}

export function getPandocContainerContent(line: string): string {
    return splitContainerPrefix(line).content;
}

export function isPandocThematicBreak(content: string): boolean {
    return THEMATIC_BREAK.test(content);
}

function parseUnorderedMarker(
    content: string,
    offset: number,
    allowNested: boolean
): ParsedPandocListMarker | null {
    const match = content.match(UNORDERED_LIST_MARKER);
    if (!match || isPandocThematicBreak(content)) {
        return null;
    }

    const indentColumns = getIndentColumns(match[1]);
    return allowNested || indentColumns <= 3
        ? createMarker(
            'bullet',
            indentColumns,
            offset,
            match[1].length,
            match[2].length,
            match[3] ?? '',
            true
        )
        : null;
}

function parseOrderedMarker(
    content: string,
    offset: number,
    allowNested: boolean
): ParsedPandocListMarker | null {
    const match = content.match(ORDERED_LIST_MARKER);
    if (!match) {
        return null;
    }

    const indentColumns = getIndentColumns(match[1]);
    if (!allowNested && indentColumns > 3) {
        return null;
    }

    const spacing = match[3];
    const ordered = parsePandocOrderedMarker(match[2]);
    return {
        ...createMarker(
            'ordered',
            indentColumns,
            offset,
            match[1].length,
            match[2].length,
            spacing,
            !isAmbiguousUppercasePeriodMarker(ordered) || isWideMarkerSpacing(spacing)
        ),
        orderedStartNumber: ordered.number,
        orderedGroup: `${ordered.style}:${ordered.delimiter}`
    };
}

function parseDefinitionMarker(
    content: string,
    offset: number,
    allowNested: boolean
): ParsedPandocListMarker | null {
    const match = content.match(DEFINITION_LIST_MARKER);
    if (!match) {
        return null;
    }

    const indentColumns = getIndentColumns(match[1]);
    return allowNested || indentColumns <= 3
        ? createMarker(
            'definition',
            indentColumns,
            offset,
            match[1].length,
            1,
            match[2] ?? '',
            true
        )
        : null;
}

function createMarker(
    kind: PandocListMarkerKind,
    indentColumns: number,
    offset: number,
    indentLength: number,
    markerLength: number,
    spacing: string,
    hasValidMarkerSpacing: boolean
): ParsedPandocListMarker {
    return {
        kind,
        indentColumns,
        contentIndentColumns: getContentIndentColumns(indentColumns, markerLength, spacing),
        markerStart: offset + indentLength,
        markerEnd: offset + indentLength + markerLength,
        hasValidMarkerSpacing
    };
}

function splitContainerPrefix(line: string): { content: string; offset: number } {
    let offset = 0;
    for (let end = getQuoteMarkerEnd(line, 0); end >= 0; end = getQuoteMarkerEnd(line, end)) {
        offset = end;
    }
    return { content: offset === 0 ? line : line.slice(offset), offset };
}

/** Get the offset after a quote marker, with the space on both sides of it, or -1. */
export function getQuoteMarkerEnd(line: string, start: number): number {
    let offset = start;
    while (offset < start + 3 && line[offset] === ' ') {
        offset++;
    }
    if (line[offset] !== '>') {
        return -1;
    }
    offset++;
    return line[offset] === ' ' || line[offset] === '\t' ? offset + 1 : offset;
}

/** Whether Pandoc accepts the space after a marker which could also be an initial. */
export function isWideMarkerSpacing(spacing: string): boolean {
    return spacing.length >= 2 || spacing.includes('\t') || spacing.length === 0;
}

/** Return the minimum ASCII padding Pandoc needs before ordered-list item content. */
export function getPandocOrderedMarkerSpacing(marker: string): ' ' | '  ' {
    return isAmbiguousUppercasePeriodMarker(parsePandocOrderedMarker(marker)) ? '  ' : ' ';
}

function isAmbiguousUppercasePeriodMarker(marker: ParsedOrderedMarker): boolean {
    return marker.delimiter === 'period' &&
        (marker.style === 'upper-alpha' ||
            (marker.style === 'upper-roman' &&
                AMBIGUOUS_UPPER_ROMAN_VALUES.has(marker.number)));
}

function getContentIndentColumns(
    indentColumns: number,
    markerLength: number,
    spacing: string
): number {
    let column = indentColumns + markerLength;
    for (const character of spacing) {
        column += character === '\t' ? 4 - (column % 4) : 1;
    }
    const markerEndColumn = indentColumns + markerLength;
    return column - markerEndColumn <= 4 ? column : markerEndColumn + 1;
}

/** Read a marker with a valid numeral. */
function parsePandocOrderedMarker(marker: string): ParsedOrderedMarker {
    const twoParens = marker.startsWith('(');
    const numeral = marker.slice(twoParens ? 1 : 0, -1);
    return {
        ...parseNumeral(numeral),
        delimiter: twoParens ? 'two-parens' : marker.endsWith('.') ? 'period' : 'one-paren'
    };
}

function parseNumeral(numeral: string): Omit<ParsedOrderedMarker, 'delimiter'> {
    if (/^\d+$/.test(numeral)) {
        return { style: 'decimal', number: Number(numeral) };
    }
    if (numeral === '#') {
        return { style: 'default', number: 1 };
    }
    if (numeral.startsWith('@')) {
        return { style: 'example', number: 1 };
    }

    const letterCase = numeral === numeral.toUpperCase() ? 'upper' : 'lower';
    return numeral.length > 1 || numeral.toLowerCase() === 'i'
        ? { style: `${letterCase}-roman`, number: romanToNumber(numeral) }
        : { style: `${letterCase}-alpha`, number: letterToNumber(numeral) };
}
