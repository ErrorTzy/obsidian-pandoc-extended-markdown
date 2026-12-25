import type { OrderedListMarkerStyle } from '../../../shared/types/orderedListTypes';
import type { OrderedListMarkerDelimiter } from '../../../shared/lists/orderedListMarkers';

import { getIndentColumns } from '../../../shared/blocks/indentation';
import { ORDERED_MARKER } from '../../../shared/lists/markerPatterns';
import { letterToNumber, romanToNumber } from '../../../shared/lists/numerals';
import { splitOrderedMarker } from '../../../shared/lists/orderedListMarkers';

/** What a marker counts as, and with which numeral. */
export interface OrderedMarker {
    style: OrderedListMarkerStyle;
    ordinal: number;
}

/** The parts of a line which starts an ordered item. */
interface OrderedLine {
    indent: string;
    indentColumns: number;
    numeral: string;
    delimiter: OrderedListMarkerDelimiter;
}

const ORDERED_LINE = new RegExp(String.raw`^(\s*)(${ORDERED_MARKER})(?:\s|$)`);
const DELIMITER_NAMES: Record<OrderedListMarkerDelimiter, string> = {
    '.': 'period',
    ')': 'one-paren',
    '()': 'two-parens'
};
const ROMAN_CHARACTERS = /^[ivxlcdm]+$/i;

/**
 * Reads the markers of the ordered items in some lines, which must not change. Only the items
 * around a marker like `i.` tell whether it is a letter or a Roman numeral.
 */
export class OrderedMarkerReader {
    /** The markers by their line, as each one can depend on all before it. */
    private readonly markers = new Map<number, OrderedMarker | null>();

    constructor(private readonly lines: readonly string[]) {}

    read(index: number): OrderedMarker | null {
        let start = index;
        while (start > 0 && !this.markers.has(start - 1) && ORDERED_LINE.test(this.lines[start - 1])) {
            start--;
        }
        // From the start of the list, as a recursion could be too deep in a long one.
        for (let line = start; line <= index; line++) {
            if (!this.markers.has(line)) {
                this.markers.set(line, this.parse(line));
            }
        }
        return this.markers.get(index) ?? null;
    }

    private parse(index: number): OrderedMarker | null {
        const line = readOrderedLine(this.lines[index]);
        if (!line) {
            return null;
        }
        const { numeral, delimiter } = line;
        const name = DELIMITER_NAMES[delimiter];
        const isDecimal = /^\d/.test(numeral);
        const isRoman = !isDecimal && this.isRoman(line, index);
        const ordinal = isDecimal ? Number(numeral)
            : isRoman ? romanToNumber(numeral) : letterToNumber(numeral);
        const letterCase = numeral === numeral.toUpperCase() ? 'upper' : 'lower';
        const style = isDecimal ? `decimal-${name}` : `${letterCase}-${isRoman ? 'roman' : 'alpha'}-${name}`;
        return ordinal < 1 ? null : { style: style as OrderedListMarkerStyle, ordinal };
    }

    private isRoman(line: OrderedLine, index: number): boolean {
        const { numeral } = line;
        if (!ROMAN_CHARACTERS.test(numeral) || numeral.length > 1) {
            return numeral.length > 1;
        }
        const previousStyle = this.findPreviousStyle(line, index);
        return previousStyle
            ? previousStyle.includes('roman')
            : /^i$/i.test(numeral) || this.hasRomanAfter(line, index);
    }

    /** Get the style of the last item with the same indentation and delimiter in the list. */
    private findPreviousStyle(
        { indent, indentColumns, delimiter }: OrderedLine,
        index: number
    ): OrderedListMarkerStyle | null {
        for (let line = index - 1; line >= 0; line--) {
            const marker = this.markers.get(line);
            const previous = marker && readOrderedLine(this.lines[line]);
            if (!previous || previous.indentColumns < indentColumns) {
                return null;
            }
            if (previous.indent === indent && previous.delimiter === delimiter) {
                return marker.style;
            }
        }
        return null;
    }

    /** Whether the next item of the list has a Roman numeral which is no letter. */
    private hasRomanAfter({ indentColumns, delimiter }: OrderedLine, index: number): boolean {
        for (let line = index + 1; line < this.lines.length; line++) {
            const text = this.lines[line];
            if (!text.trim() || getIndentColumns(text.match(/^\s*/)?.[0] ?? '') < indentColumns) {
                return false;
            }
            const next = readOrderedLine(text);
            if (next?.indentColumns === indentColumns && next.delimiter === delimiter) {
                return next.numeral.length > 1 && ROMAN_CHARACTERS.test(next.numeral);
            }
        }
        return false;
    }
}

function readOrderedLine(line: string): OrderedLine | null {
    const match = line.match(ORDERED_LINE);
    if (!match) {
        return null;
    }
    const [, indent, marker] = match;
    return { indent, indentColumns: getIndentColumns(indent), ...splitOrderedMarker(marker) };
}
