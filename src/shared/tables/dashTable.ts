import {
    PANDOC_TEXT_COLUMNS,
    createPandocTableCell,
    createPandocTableColumns,
    normalizeHeaderRows
} from './types';
import type {
    PandocTableAlignment,
    PandocTableCell,
    PandocTableGrid,
    PandocTableParseContext
} from './types';

import {
    DashLine,
    isBlankLine,
    isDashLine,
    isFencedDivEnd,
    parseDashLine,
    skipBlankLines
} from '../blocks/sourceLines';
import { getOffsetAtWidth, getTextWidth } from './textWidth';

interface DashTableForm {
    /** Whether the table starts with its rows, whose first one then sets the alignment. */
    headless: boolean;
}

interface LineSegment {
    text: string;
    start: number;
}

/** A simple table, whose rows each occupy one line. */
export function parseSimpleTable(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext,
    { headless }: DashTableForm
): PandocTableGrid | null {
    const dashLineIndex = headless ? startLine : startLine + 1;
    const dashLine = parseDashLine(lines[dashLineIndex]);
    if (!dashLine) {
        return null;
    }

    const rowLines = collectRowLines(lines, dashLineIndex + 1, context);
    const rowEnd = dashLineIndex + 1 + rowLines.length;
    const hasFooter = isDashLine(lines[rowEnd]);
    const endsWithoutBlankLine = rowEnd >= lines.length && !context.endsWithBlankLine;
    if (rowLines.length === 0 || (!hasFooter && (headless || endsWithoutBlankLine))) {
        return null;
    }

    const alignmentLine = headless ? dashLineIndex + 1 : startLine;
    const alignments = getAlignments([lines[alignmentLine]], dashLine);
    const toRow = (line: number): PandocTableCell[] =>
        createRow(lines, [line], dashLine, false);
    return {
        kind: 'simple',
        columns: createPandocTableColumns(alignments, alignments.map(() => 0)),
        head: headless ? [] : normalizeHeaderRows([toRow(startLine)]),
        body: rowLines.map(toRow),
        foot: [],
        startLine,
        endLine: hasFooter ? rowEnd : rowEnd - 1
    };
}

/** A multiline table, whose rows are separated by blank lines. */
export function parseMultilineTable(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext,
    { headless }: DashTableForm
): PandocTableGrid | null {
    const headLines = headless ? [] : collectMultilineHeader(lines, startLine);
    if (!headLines) {
        return null;
    }
    const dashLineIndex = headless ? startLine : startLine + headLines.length + 1;
    const dashLine = parseDashLine(lines[dashLineIndex]);
    if (!dashLine) {
        return null;
    }

    const rows: number[][] = [];
    let index = dashLineIndex + 1;
    while (index < lines.length) {
        const rowLines = collectRowLines(lines, index, context);
        if (rowLines.length === 0) {
            break;
        }
        rows.push(rowLines);
        index = skipBlankLines(lines, index + rowLines.length);
    }
    if (rows.length === 0 || !isDashLine(lines[index])) {
        return null;
    }

    const alignmentLines = headless ? [dashLineIndex + 1] : headLines;
    return {
        kind: 'multiline',
        columns: createPandocTableColumns(
            getAlignments(alignmentLines.map(line => lines[line]), dashLine),
            getWidthsFromDashLine(dashLine)
        ),
        head: headless ? [] : normalizeHeaderRows([createRow(lines, headLines, dashLine, true)]),
        body: rows.map(rowLines => createRow(lines, rowLines, dashLine, false)),
        foot: [],
        startLine,
        endLine: index
    };
}

/** The header may contain blank lines and runs up to the next dashed line. */
function collectMultilineHeader(lines: string[], startLine: number): number[] | null {
    if (!isDashLine(lines[startLine]) || isBlankLine(lines[startLine + 1])) {
        return null;
    }
    const header: number[] = [];
    let index = startLine + 1;
    while (index < lines.length && !isDashLine(lines[index])) {
        header.push(index);
        index++;
    }
    return header.length > 0 && index < lines.length ? header : null;
}

function collectRowLines(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext
): number[] {
    const rowLines: number[] = [];
    for (let index = startLine; index < lines.length; index++) {
        const line = lines[index];
        if (isBlankLine(line) || isDashLine(line) ||
            (context.inFencedDiv && isFencedDivEnd(line))) {
            break;
        }
        rowLines.push(index);
    }
    return rowLines;
}

/** Get the display column where each column of the table starts. */
export function getColumnStarts({ indent, runs }: DashLine): number[] {
    let next = indent;
    return runs.map(({ extent }) => {
        const start = next;
        next += extent;
        return start;
    });
}

/** Split a line where the dashed line starts each column. */
export function splitDashColumns(line: string, dashLine: DashLine): LineSegment[] {
    let offset = getOffsetAtWidth(line, 0, dashLine.indent);
    return dashLine.runs.map((run, index) => {
        const start = offset;
        const isLast = index === dashLine.runs.length - 1;
        offset = isLast ? line.length : getOffsetAtWidth(line, offset, run.extent);
        return { text: line.slice(start, offset), start };
    });
}

function createRow(
    lines: string[],
    rowLines: number[],
    dashLine: DashLine,
    trimLeadingLines: boolean
): PandocTableCell[] {
    const segments = rowLines.map(line => splitDashColumns(lines[line], dashLine));
    const starts = getColumnStarts(dashLine);
    return dashLine.runs.map((run, column) => {
        const texts = segments.map(row => row[column].text.trim());
        const content = getFirstParagraph(texts, trimLeadingLines);
        return createPandocTableCell(
            content.source,
            content.source.split('\n').map((text, index) => {
                const row = Math.max(content.startIndex, 0) + index;
                const segment = segments[row][column];
                const leadingSpace = segment.text.length - segment.text.trimStart().length;
                return {
                    line: rowLines[row],
                    column: segment.start + (text ? leadingSpace : 0)
                };
            }),
            {
                top: rowLines[0],
                bottom: rowLines[rowLines.length - 1],
                left: starts[column],
                right: starts[column] + run.extent
            }
        );
    });
}

/**
 * Pandoc reads one inline sequence per cell, so text after a blank line within
 * a column is dropped. A body cell may start with a single empty line at most.
 */
function getFirstParagraph(
    texts: string[],
    trimLeadingLines: boolean
): { source: string; startIndex: number } {
    const firstText = texts.findIndex(text => text !== '');
    if (firstText === -1 || (!trimLeadingLines && firstText > 1)) {
        return { source: '', startIndex: -1 };
    }
    const blankAfter = texts.indexOf('', firstText);
    return {
        source: texts.slice(firstText, blankAfter === -1 ? undefined : blankAfter).join('\n'),
        startIndex: firstText
    };
}

function getAlignments(lines: string[], dashLine: DashLine): PandocTableAlignment[] {
    const segments = lines.map(line => splitDashColumns(line, dashLine));
    return dashLine.runs.map((run, column) => {
        const shortest = findAligningText(segments.map(row => row[column].text.trimEnd()));
        if (shortest === null) {
            return 'default';
        }
        const extendsLeft = shortest.startsWith(' ');
        const extendsRight = getTextWidth(shortest) < run.dashes;
        if (extendsLeft && extendsRight) {
            return 'center';
        }
        if (extendsLeft) {
            return 'right';
        }
        return extendsRight ? 'left' : 'default';
    });
}

/** Find the shortest text of a header cell, whose position over the dashes sets the alignment. */
export function findAligningText(texts: string[]): string | null {
    return texts.reduce<string | null>((shortest, text) => text !== '' &&
        (shortest === null || Array.from(text).length < Array.from(shortest).length)
        ? text
        : shortest, null);
}

/** Port of `widthsFromIndices` for the column starts of a multiline table. */
function getWidthsFromDashLine(dashLine: DashLine): number[] {
    const lengths = [dashLine.indent, ...dashLine.runs.map(run => run.extent)];
    // The last column has no intercolumn space, so the reader adds one back.
    lengths[lengths.length - 1]++;
    const last = lengths[lengths.length - 1];
    const previous = lengths[lengths.length - 2];
    if (last < previous && previous - last <= 2) {
        lengths[lengths.length - 1] = previous;
    }
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const lastIndex = dashLine.indent + 1 +
        dashLine.runs.reduce((sum, run) => sum + run.extent, 0);
    const quotient = Math.max(total, PANDOC_TEXT_COLUMNS, lastIndex);
    return lengths.slice(1).map(length => length / quotient);
}
