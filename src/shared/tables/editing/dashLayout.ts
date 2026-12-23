/** Rewrites simple and multiline tables, whose columns are set by a dashed line. */
import type { PandocTable, PandocTableAlignment, PandocTableCell } from '../types';

import { isBlankLine, isDashLine, parseDashLine } from '../sourceLines';
import type { DashLine, DashRun } from '../sourceLines';
import { getOffsetAtWidth, getTextWidth } from '../textWidth';
import { EMPTY_CELL_PLACEHOLDER } from './cellText';

/** A single dash followed by a space would be a list marker. */
const MINIMUM_DASHES = 2;

interface DashLayout {
    dashLine: DashLine;
    /** Index of the line which sets the columns. */
    dashLineIndex: number;
    headless: boolean;
}

/** A change to one column, applied to every line of the table. */
interface ColumnChange {
    column: number;
    run: DashRun;
    /** Spaces which keep the text of other rows aligned with the dashes. */
    before: number;
}

/** Width at which the text of a multiline table cell wraps. */
export function getDashCellWidth(
    lines: readonly string[],
    table: PandocTable,
    cell: PandocTableCell
): number {
    if (table.kind === 'simple' || !cell.area) {
        return Infinity;
    }
    const { dashLine } = getLayout(lines, table);
    const column = findColumn(dashLine, cell);
    const { dashes } = dashLine.runs[column];
    if (!table.head.flat().includes(cell)) {
        return Math.max(dashes, ...cell.source.split('\n').map(getTextWidth));
    }
    const margins = { left: 1, right: 1, center: 2, default: 0 };
    return Math.max(1, dashes - margins[table.columns[column].alignment]);
}

export function writeDashCell(
    lines: readonly string[],
    table: PandocTable,
    cell: PandocTableCell,
    source: string[]
): string[] | null {
    const { area } = cell;
    if (!area) {
        return null;
    }
    const layout = getLayout(lines, table);
    const column = findColumn(layout.dashLine, cell);
    const { alignment } = table.columns[column];
    const isHeader = area.bottom < layout.dashLineIndex;
    // Without a header, the first line below the dashes sets the alignment.
    const aligningLines = isHeader ? source : source.slice(0, 1);
    const setsAlignment = isHeader ||
        (layout.headless && area.top === layout.dashLineIndex + 1);
    const change = resizeColumn(
        layout.dashLine.runs,
        column,
        alignment,
        source,
        setsAlignment ? aligningLines : null
    );

    const row = writeRow(lines, layout, cell, source, change, alignment);
    const result = lines.slice(0, table.gridStartLine);
    for (let line = table.gridStartLine; line <= table.gridEndLine; line++) {
        if (line === area.top) {
            result.push(...row);
        } else if (line < area.top || line > area.bottom) {
            result.push(resizeLine(lines[line], layout, change, line));
        }
    }
    return [...result, ...lines.slice(table.gridEndLine + 1)];
}

/** Insert an empty row below a row of the table. */
export function insertDashRow(
    lines: readonly string[],
    table: PandocTable,
    rowIndex: number
): string[] | null {
    const area = [...table.head, ...table.body][rowIndex]?.[0].area;
    if (!area) {
        return null;
    }
    const layout = getLayout(lines, table);
    const isHeader = area.bottom < layout.dashLineIndex;
    const index = isHeader ? layout.dashLineIndex : area.bottom;
    const row = createPlaceholderRow(layout.dashLine);
    const isMultiline = table.kind === 'multiline';
    return [
        ...lines.slice(0, index + 1),
        ...(isMultiline && !isHeader ? [''] : []),
        row,
        ...(isMultiline && isHeader ? [''] : []),
        ...lines.slice(index + 1)
    ];
}

function getLayout(lines: readonly string[], table: PandocTable): DashLayout {
    const dashLines = lines.flatMap((line, index) =>
        index >= table.gridStartLine && index <= table.gridEndLine && isDashLine(line)
            ? [index]
            : []);
    // Multiline tables with a header also begin with a dashed line.
    const isBelowTopLine = table.kind === 'multiline' && dashLines.length > 2;
    const dashLineIndex = dashLines[isBelowTopLine ? 1 : 0];
    return {
        dashLine: parseDashLine(lines[dashLineIndex]) as DashLine,
        dashLineIndex,
        headless: dashLineIndex === table.gridStartLine
    };
}

function findColumn({ indent, runs }: DashLine, cell: PandocTableCell): number {
    let left = indent;
    return runs.findIndex(run => {
        const isMatch = left === cell.area?.left;
        left += run.extent;
        return isMatch;
    });
}

/** Make room for text, with dashes which still give the column its alignment. */
function resizeColumn(
    runs: DashRun[],
    column: number,
    alignment: PandocTableAlignment,
    source: string[],
    aligningLines: string[] | null
): ColumnChange {
    const run = runs[column];
    const isLast = column === runs.length - 1;
    const gap = isLast ? 0 : 1;
    const width = Math.max(...source.map(getTextWidth));
    let { dashes } = run;
    if (aligningLines) {
        dashes = getAligningDashes(dashes, alignment, aligningLines);
    } else if (alignment === 'right' || alignment === 'center' ||
        (alignment === 'left' && !isLast && width + gap > run.extent)) {
        dashes = Math.max(dashes, width);
    }
    const added = Math.max(0, dashes - run.dashes);
    const isShifted = alignment === 'right' || alignment === 'center';
    const lead = getLead(alignment, dashes, width);
    const extent = Math.max(
        run.extent + (isShifted ? added : 0),
        dashes + gap,
        isLast ? 0 : lead + width + gap
    );
    const before = alignment === 'right' ? added : Math.floor(added / 2);
    return { column, run: { dashes, extent }, before: isShifted ? before : 0 };
}

/** Pandoc compares the shortest line of a header with the dashes below it. */
function getAligningDashes(
    dashes: number,
    alignment: PandocTableAlignment,
    lines: string[]
): number {
    const texts = lines.filter(line => line !== '');
    if (texts.length === 0) {
        return dashes;
    }
    const width = Math.max(...texts.map(getTextWidth));
    switch (alignment) {
        case 'left':
        case 'right':
            return Math.max(dashes, width + 1);
        case 'center':
            return Math.max(dashes, width + 2);
        default:
            return Math.max(MINIMUM_DASHES, getTextWidth(texts.reduce((shortest, text) =>
                Array.from(text).length < Array.from(shortest).length ? text : shortest)));
    }
}

function getLead(alignment: PandocTableAlignment, dashes: number, width: number): number {
    if (alignment === 'right') {
        return Math.max(0, dashes - width);
    }
    return alignment === 'center' ? Math.max(0, Math.floor((dashes - width) / 2)) : 0;
}

/** Rewrite the lines of a row, which grows or shrinks with its longest cell. */
function writeRow(
    lines: readonly string[],
    { dashLine }: DashLayout,
    cell: PandocTableCell,
    source: string[],
    change: ColumnChange,
    alignment: PandocTableAlignment
): string[] {
    const { top, bottom } = cell.area as NonNullable<PandocTableCell['area']>;
    const rows = lines.slice(top, bottom + 1).map(line => splitColumns(line, dashLine));
    // A cell which starts below the first line may move up to stay within the row.
    const start = Math.max(0, Math.min(
        cell.positions[0].line - top,
        rows.length - source.length
    ));
    const height = Math.max(rows.length, start + source.length);
    const changedLine = changeColumn(dashLine, change);
    const last = dashLine.runs.length - 1;
    if (rows.length === 1 && change.column !== last && source.some(Boolean) &&
        rows[0].map(text => text.trim()).join('') === EMPTY_CELL_PLACEHOLDER) {
        // The row no longer needs a placeholder to keep it from being blank.
        rows[0][last] = '';
    }

    const written = Array.from({ length: height }, (_, index) => {
        const texts = rows[index]?.slice() ?? dashLine.runs.map(() => '');
        const text = source[index - start] ?? '';
        const lead = text && getLead(alignment, change.run.dashes, getTextWidth(text));
        texts[change.column] = `${' '.repeat(lead || 0)}${text}`;
        return placeText(changedLine, texts, lines[top + index]);
    });
    while (written.length > 0 && isBlankLine(written[written.length - 1])) {
        written.pop();
    }
    const firstText = written.findIndex(line => !isBlankLine(line));
    return firstText === -1 ? [createPlaceholderRow(changedLine)] : written.slice(firstText);
}

/** A blank line would end the table or the row, so the last column has a placeholder. */
function createPlaceholderRow(dashLine: DashLine): string {
    return placeText(dashLine, dashLine.runs.map((_, index) =>
        index === dashLine.runs.length - 1 ? EMPTY_CELL_PLACEHOLDER : ''));
}

function changeColumn(dashLine: DashLine, { column, run }: ColumnChange): DashLine {
    return {
        ...dashLine,
        runs: dashLine.runs.map((old, index) => index === column ? run : old)
    };
}

/** Lay out one text per column, keeping whatever precedes the first column. */
function placeText({ indent, runs }: DashLine, texts: string[], original = ''): string {
    const indentation = original.slice(0, getOffsetAtWidth(original, 0, indent));
    return texts.reduce(
        (line, text, index) => `${line}${padEnd(text, runs[index].extent)}`,
        padEnd(indentation, indent)
    ).trimEnd();
}

function resizeLine(
    line: string,
    { dashLine, dashLineIndex }: DashLayout,
    change: ColumnChange,
    index: number
): string {
    const { column, run, before } = change;
    const old = dashLine.runs[column];
    if (run.dashes === old.dashes && run.extent === old.extent) {
        return line;
    }
    const parsed = parseDashLine(line);
    if (parsed) {
        const setsColumns = index === dashLineIndex || (
            parsed.runs.length === dashLine.runs.length && parsed.runs.length > 1);
        return setsColumns
            ? writeDashLine(changeColumn(parsed, change))
            : line.trimEnd() + '-'.repeat(run.extent - old.extent);
    }
    const texts = splitColumns(line, dashLine);
    texts[column] = `${' '.repeat(before)}${texts[column]}`;
    return placeText(changeColumn(dashLine, change), texts, line);
}

function writeDashLine({ indent, runs }: DashLine): string {
    const line = runs.map(({ dashes, extent }) => padEnd('-'.repeat(dashes), extent));
    return `${' '.repeat(indent)}${line.join('')}`;
}

function splitColumns(line: string, dashLine: DashLine): string[] {
    let offset = getOffsetAtWidth(line, 0, dashLine.indent);
    return dashLine.runs.map((run, index) => {
        const start = offset;
        const isLast = index === dashLine.runs.length - 1;
        offset = isLast ? line.length : getOffsetAtWidth(line, offset, run.extent);
        return line.slice(start, offset);
    });
}

function padEnd(text: string, width: number): string {
    return text + ' '.repeat(Math.max(0, width - getTextWidth(text)));
}
