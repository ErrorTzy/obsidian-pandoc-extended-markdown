import type { PandocBlockContainer } from './blockWalker';

import { parsePandocListMarker } from '../lists/pandocListMarkers';

const DASH_LINE = /^( {0,3})(-[- ]*)$/;
const FENCED_DIV_CLOSING = /^:{3,} *$/;
const CODE_FENCE = /^ {0,3}(?:`{3}|~{3})/;

export interface DashRun {
    /** Number of dashes in the run. */
    dashes: number;
    /** Dashes plus the spaces which separate this run from the next. */
    extent: number;
}

export interface DashLine {
    indent: number;
    runs: DashRun[];
}

export function isBlankLine(line: string | undefined): boolean {
    return line === undefined || line.trim() === '';
}

export function skipBlankLines(lines: string[], index: number): number {
    let cursor = index;
    while (cursor < lines.length && isBlankLine(lines[cursor])) {
        cursor++;
    }
    return cursor;
}

/** Parse the dashed lines which delimit simple and multiline tables. */
export function parseDashLine(line: string | undefined): DashLine | null {
    const match = line?.match(DASH_LINE);
    if (!match) {
        return null;
    }
    const runs = Array.from(match[2].matchAll(/(-+)( *)/g), run => ({
        dashes: run[1].length,
        extent: run[0].length
    }));
    return { indent: match[1].length, runs };
}

export function isDashLine(line: string | undefined): boolean {
    return line !== undefined && DASH_LINE.test(line);
}

export function isFencedDivEnd(line: string | undefined): boolean {
    return line !== undefined && FENCED_DIV_CLOSING.test(line);
}

/** Whether the text before a line is a paragraph, and not just text as in a tight list. */
export function endsParagraph({ endsWithBlankLine, texts }: PandocBlockContainer, next: number): boolean {
    return next >= texts.length
        ? endsWithBlankLine
        : isBlankLine(texts[next]) || CODE_FENCE.test(texts[next]) || isFencedDivEnd(texts[next]);
}

/** Whether a line starts any Pandoc list item, ignoring quoted markers. */
export function isListStart(line: string): boolean {
    if (/^ {0,3}>/.test(line)) {
        return false;
    }
    return parsePandocListMarker(line, false)?.hasValidMarkerSpacing === true;
}

/** Expand tabs to Pandoc's default four-column tab stops. */
export function expandTabs(line: string): string {
    if (!line.includes('\t')) {
        return line;
    }
    let expanded = '';
    for (const character of line) {
        expanded += character === '\t' ? ' '.repeat(4 - (expanded.length % 4)) : character;
    }
    return expanded;
}
