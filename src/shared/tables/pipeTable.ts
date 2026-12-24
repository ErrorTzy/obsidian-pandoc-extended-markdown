import {
    PANDOC_TEXT_COLUMNS,
    createPandocTableCell,
    createPandocTableColumns,
    normalizeHeaderRows
} from './types';
import type {
    PandocTableAlignment,
    PandocTableCell,
    PandocTableGrid
} from './types';

import { readInlineChunk } from './inlineChunks';
import { isBlankLine } from './sourceLines';
import { getTextWidth } from './textWidth';

const DELIMITER_PART = '\\s*:?-+:?\\s*';
const PIPE_DELIMITER_LINE = new RegExp(
    `^ {0,3}(?=\\S)(\\|)?(${DELIMITER_PART}(?:[|+]${DELIMITER_PART})*)(?:(\\|)\\s*)?$`
);

interface PipeCell {
    source: string;
    start: number;
}

interface PipeRow {
    cells: PipeCell[];
    /** Line after the row; code spans can carry a row across lines. */
    nextLine: number;
}

interface PipeDelimiter {
    alignments: PandocTableAlignment[];
    lengths: number[];
}

/** Text of the table's paragraph, with the offset of each line. */
class PipeTableSource {
    private static readonly latest = new WeakMap<string[], PipeTableSource>();

    readonly text: string;
    private readonly lineOffsets: number[] = [];

    /** Any line can start a table, so the lines of a paragraph share its text. */
    static of(lines: string[], startLine: number): PipeTableSource {
        let source = PipeTableSource.latest.get(lines);
        if (source?.getOffset(startLine) === undefined) {
            source = new PipeTableSource(lines, startLine);
            PipeTableSource.latest.set(lines, source);
        }
        return source;
    }

    private constructor(private readonly lines: string[], private readonly startLine: number) {
        let endLine = startLine;
        while (endLine < lines.length && !isBlankLine(lines[endLine])) {
            endLine++;
        }
        const paragraph = lines.slice(startLine, endLine);
        this.text = paragraph.join('\n');
        let offset = 0;
        paragraph.forEach(line => {
            this.lineOffsets.push(offset);
            offset += line.length + 1;
        });
    }

    getLine(line: number): string | undefined {
        return this.lines[line];
    }

    getOffset(line: number): number | undefined {
        return this.lineOffsets[line - this.startLine];
    }

    getPosition(offset: number, fromLine: number): { line: number; column: number } {
        let index = fromLine - this.startLine;
        while (index + 1 < this.lineOffsets.length && this.lineOffsets[index + 1] <= offset) {
            index++;
        }
        return { line: index + this.startLine, column: offset - this.lineOffsets[index] };
    }
}

export function parsePipeTable(lines: string[], startLine: number): PandocTableGrid | null {
    if (!/^ {0,3}\S/.test(lines[startLine] ?? '') || !lines[startLine].includes('|')) {
        return null;
    }

    const source = PipeTableSource.of(lines, startLine);
    const header = readPipeRow(source, startLine);
    const delimiter = header && parseDelimiter(lines[header.nextLine]);
    if (!header || !delimiter) {
        return null;
    }

    const columnCount = delimiter.alignments.length;
    const rows = [header.cells.slice(0, columnCount)];
    const rowLines = [startLine];
    let nextLine = header.nextLine + 1;
    for (let row = readPipeRow(source, nextLine); row; row = readPipeRow(source, nextLine)) {
        rows.push(row.cells.slice(0, columnCount));
        rowLines.push(nextLine);
        nextLine = row.nextLine;
    }

    const [head, ...body] = rows.map((row, index) =>
        createRow(row, columnCount, source, rowLines[index])
    );
    return {
        kind: 'pipe',
        columns: createPandocTableColumns(
            delimiter.alignments,
            getRelativeWidths(delimiter.lengths, rows)
        ),
        head: normalizeHeaderRows([head]),
        body,
        foot: [],
        startLine,
        endLine: nextLine - 1
    };
}

function readPipeRow(source: PipeTableSource, line: number): PipeRow | null {
    const lineStart = source.getOffset(line);
    if (lineStart === undefined || !source.getLine(line)?.includes('|')) {
        return null;
    }

    const text = source.text;
    let offset = lineStart;
    while (text[offset] === ' ') {
        offset++;
    }
    const hasOpeningPipe = text[offset] === '|';
    if (hasOpeningPipe) {
        offset++;
    }

    const cells: PipeCell[] = [];
    while (true) {
        const start = offset;
        while (offset < text.length && text[offset] !== '|' && text[offset] !== '\n') {
            offset = readInlineChunk(text, offset)?.end ?? offset + 1;
        }
        cells.push({ source: text.slice(start, offset), start });
        if (text[offset] !== '|') {
            break;
        }
        offset++;
    }

    if (cells.length === 1 && !hasOpeningPipe) {
        return null;
    }
    const lastLine = source.getPosition(Math.max(lineStart, offset - 1), line).line;
    return { cells, nextLine: lastLine + 1 };
}

function parseDelimiter(line: string | undefined): PipeDelimiter | null {
    const match = line?.match(PIPE_DELIMITER_LINE);
    if (!match) {
        return null;
    }
    const parts = match[2].split(/[|+]/).map(part => part.trim());
    if (parts.length === 1 && !match[1] && !match[3]) {
        return null;
    }
    return {
        alignments: parts.map(getDelimiterAlignment),
        lengths: parts.map(part => part.length)
    };
}

function getDelimiterAlignment(part: string): PandocTableAlignment {
    const left = part.startsWith(':');
    const right = part.endsWith(':');
    if (left && right) {
        return 'center';
    }
    if (left) {
        return 'left';
    }
    return right ? 'right' : 'default';
}

/** Rows wider than the text column make Pandoc use the delimiter's proportions. */
function getRelativeWidths(lengths: number[], rows: PipeCell[][]): number[] {
    const delimiterWidth = lengths.reduce((total, length) => total + length, 0);
    const widest = rows.reduce((maximum, row) => Math.max(
        maximum,
        row.reduce((total, cell) => total + getTextWidth(cell.source), 0)
    ), delimiterWidth);
    return widest + lengths.length + 1 > PANDOC_TEXT_COLUMNS
        ? lengths.map(length => length / delimiterWidth)
        : lengths.map(() => 0);
}

function createRow(
    cells: PipeCell[],
    columnCount: number,
    source: PipeTableSource,
    line: number
): PandocTableCell[] {
    return Array.from({ length: columnCount }, (_, index) => {
        const cell = cells[index];
        if (!cell) {
            return createPandocTableCell();
        }
        const text = cell.source.trim();
        const leadingSpace = cell.source.length - cell.source.trimStart().length;
        const textStart = cell.start + (text ? leadingSpace : 0);
        const areaStart = source.getPosition(cell.start, line);
        const areaEnd = source.getPosition(cell.start + cell.source.length, line);
        return createPandocTableCell(
            text,
            getLineOffsets(text).map(offset => source.getPosition(textStart + offset, line)),
            {
                top: areaStart.line,
                bottom: areaEnd.line,
                left: areaStart.column,
                right: areaEnd.column
            }
        );
    });
}

function getLineOffsets(text: string): number[] {
    let offset = 0;
    return text.split('\n').map(line => {
        const start = offset;
        offset += line.length + 1;
        return start;
    });
}
