import type { ContainedTableLines } from '../../document/documentTables';
import type { PandocBlockOptions } from '../../blocks/blockWalker';
import type { PandocTable, PandocTableCell, PandocTablePosition } from '../types';

import { escapePandocListMarker } from '../../lists/pandocListMarkers';
import { walkPandocBlocks } from '../../blocks/blockWalker';
import { isEscaped } from '../../inline/escapes';
import { readInlineChunk } from '../../inline/inlineChunks';
import { createFragmentLines, expandTabs } from '../../blocks/sourceLines';
import { getTextWidth } from '../textWidth';
import { getPandocTableCells } from '../types';
import { getCaptionWidth, writeCaption } from './captionLayout';
import {
    EMPTY_CELL_PLACEHOLDER,
    readBlockText,
    readLineText,
    readWrappedText,
    writeBreakingLines,
    writeLineSource
} from './cellText';
import type { TableCellText } from './cellText';
import { getDashCellWidth, insertDashRow, writeDashCell } from './dashLayout';
import { getGridCellWidth, insertGridRow, writeGridCell } from './gridLayout';
import { insertPipeRow, writePipeCell } from './pipeLayout';
import { wrapBlockText, wrapInlineText } from './textWrapping';

const CAPTION_WORD = /^[Tt]able:/;

/** Index of a cell in reading order, or the caption. */
export type TableCellIndex = number | 'caption';

/**
 * Edits single cells in the source of a table. Every result is parsed again, and
 * is only returned if it changes nothing but the intended cell.
 */
export class PandocTableEditor {
    readonly cells: PandocTableCell[];

    private constructor(
        /** Lines of the table and its caption, without container markup. */
        readonly lines: readonly string[],
        readonly table: PandocTable,
        private readonly options: PandocBlockOptions,
        private readonly context: ContainedTableLines['context']
    ) {
        this.cells = getPandocTableCells(table);
    }

    static create(
        lines: readonly string[],
        options: PandocBlockOptions,
        context: ContainedTableLines['context']
    ): PandocTableEditor | null {
        const table = parseTable(lines, options, context);
        return table && new PandocTableEditor(lines, table, options, context);
    }

    /** The text of a cell as it is edited, or null if it is not in the source. */
    read(index: TableCellIndex): TableCellText | null {
        const { caption, kind } = this.table;
        if (index === 'caption') {
            return caption && readWrappedText(caption.source, getCaptionPositions(this.table));
        }
        const { source, positions } = this.cells[index] ?? {};
        if (source === undefined) {
            return null;
        }
        if (positions.length === 0) {
            return { text: '', spans: [] };
        }
        switch (kind) {
            case 'grid':
                return readBlockText(source, positions, this.options);
            case 'multiline':
                return readWrappedText(source, positions);
            default:
                return readLineText(source, positions, kind === 'pipe');
        }
    }

    /**
     * Lines of the table with new text in one cell, or null if that is impossible: either there is no
     * place for the text (`writeSource()`), or Pandoc would read the table in another way
     * (`isExpectedEdit()`). The latter is common for the first candidates, so it is no error.
     */
    write(index: TableCellIndex, text: string): string[] | null {
        if (this.read(index)?.text === text) {
            return [...this.lines];
        }
        const expanded = text.split('\n').map(expandTabs).join('\n');
        for (const candidate of getCandidates(expanded)) {
            const source = this.createSource(index, candidate);
            const lines = this.writeSource(index, source);
            if (lines && this.isExpectedEdit(lines, index, source.join('\n'))) {
                return lines;
            }
        }
        return null;
    }

    /**
     * Lines of the table with an empty row below the given row, or null if there is no such row, or
     * Pandoc would not read the result as the same table with an empty row.
     */
    insertRow(rowIndex: number): string[] | null {
        const { lines, table } = this;
        const lastRow = table.head.length + table.body.length - 1;
        if (rowIndex < 0 || rowIndex > lastRow) {
            return null;
        }
        const insert = { pipe: insertPipeRow, simple: insertDashRow, multiline: insertDashRow, grid: insertGridRow };
        const result = insert[table.kind](lines, table, rowIndex);
        const inserted = result && parseTable(result, this.options, this.context);
        if (!result || !inserted) {
            return null;
        }
        const body = [...inserted.body];
        const [row] = body.splice(rowIndex + 1 - table.head.length, 1);
        const isEmptyRow = row?.length === table.columns.length &&
            row.every(cell => normalizeSource(cell.source) === '');
        return isEmptyRow && describe({ ...inserted, body }) === describe(table)
            ? result
            : null;
    }

    private createSource(index: TableCellIndex, text: string): string[] {
        const { lines, table, options } = this;
        if (index === 'caption') {
            return table.caption
                ? wrapLines(writeBreakingLines(text), getCaptionWidth(lines, table.caption))
                : [];
        }
        const cell = this.cells[index];
        switch (table.kind) {
            case 'grid': {
                const source = text.split('\n').map(line => line.trimEnd());
                while (source.length > 0 && source[source.length - 1] === '') {
                    source.pop();
                }
                return wrapBlockText(source.join('\n'), getGridCellWidth(cell), options);
            }
            case 'multiline':
                return wrapLines(
                    writeBreakingLines(text),
                    getDashCellWidth(lines, table, cell)
                );
            default:
                return [writeLineSource(text, table.kind === 'pipe')];
        }
    }

    private writeSource(index: TableCellIndex, source: string[]): string[] | null {
        const { lines, table } = this;
        if (index === 'caption') {
            return table.caption && writeCaption(lines, table.caption, source);
        }
        const cell = this.cells[index];
        if (!cell) {
            return null;
        }
        switch (table.kind) {
            case 'grid':
                return writeGridCell(lines, table, cell, source);
            case 'pipe':
                return writePipeCell(lines, table, cell, source[0]);
            default:
                return writeDashCell(lines, table, cell, source);
        }
    }

    private isExpectedEdit(lines: string[], index: TableCellIndex, source: string): boolean {
        const { table } = this;
        const edited = parseTable(lines, this.options, this.context);
        const expected = index === 'caption'
            ? { ...table, caption: table.caption && { ...table.caption, source } }
            : replaceCell(table, this.cells[index], source);
        // Pandoc does not read a caption without text or attributes.
        return edited !== null && (index !== 'caption' || source !== '') &&
            describe(edited) === describe(expected);
    }
}

function parseTable(
    lines: readonly string[],
    options: PandocBlockOptions,
    context: ContainedTableLines['context']
): PandocTable | null {
    let table: PandocTable | null = null;
    walkPandocBlocks(
        createFragmentLines(lines),
        options,
        {
            onTable: (_container, candidate) => {
                table ??= candidate;
            }
        },
        context
    );
    const parsed = table as PandocTable | null;
    return parsed?.startLine === 0 && parsed.endLine === lines.length - 1 ? parsed : null;
}

/** Source which Pandoc might only read as intended with additional escapes. */
function getCandidates(text: string): string[] {
    if (text.trim() === '') {
        return ['', EMPTY_CELL_PLACEHOLDER];
    }
    const escaped = escapeDelimiters(text);
    const escapeLines = (value: string): string => value.split('\n').map(escapeStart).join('\n');
    return Array.from(new Set([
        text,
        escapeStart(text),
        escaped,
        escapeStart(escaped),
        escapeLines(text),
        escapeLines(escaped)
    ]));
}

/** Escape text which would begin a block, or a border, in the first column. */
function escapeStart(text: string): string {
    const content = text.trimStart();
    if (CAPTION_WORD.test(content)) {
        return content.replace(':', '\\:');
    }
    const escaped = escapePandocListMarker(content);
    return escaped === content && /^[^\p{L}\p{N}\s\\]/u.test(content) ? `\\${content}` : escaped;
}

/** Escape delimiters whose counterpart could be found outside of the cell. */
function escapeDelimiters(text: string): string {
    let escaped = '';
    for (let offset = 0; offset < text.length;) {
        const end = readInlineChunk(text, offset)?.end;
        escaped += end === undefined && /[`$<{]/.test(text[offset]) ? '\\' : '';
        escaped += text.slice(offset, end ?? offset + 1);
        offset = end ?? offset + 1;
    }
    // A final backslash would escape whatever follows the text.
    return isEscaped(escaped, escaped.length) ? `${escaped}\\` : escaped;
}

function wrapLines(lines: string[], width: number): string[] {
    return width === Infinity || lines.every(line => getTextWidth(line) <= width)
        ? lines
        : lines.map(line => wrapInlineText(line, width)).flat();
}

function getCaptionPositions({ caption }: PandocTable): PandocTablePosition[] {
    return (caption?.source ?? '').split('\n').map((_, index) => ({
        line: (caption?.startLine ?? 0) + index,
        column: index === 0 ? caption?.position.column ?? 0 : 0
    }));
}

function replaceCell(table: PandocTable, cell: PandocTableCell, source: string): PandocTable {
    const replaceIn = (rows: PandocTableCell[][]): PandocTableCell[][] =>
        rows.map(row => row.map(other => other === cell ? { ...cell, source } : other));
    return {
        ...table,
        head: replaceIn(table.head),
        body: replaceIn(table.body),
        foot: replaceIn(table.foot)
    };
}

/** Describe everything about a table except its layout. */
function describe({ kind, columns, head, body, foot, caption }: PandocTable): string {
    const describeRows = (rows: PandocTableCell[][]): unknown =>
        rows.map(row => row.map(({ source, rowSpan, colSpan }) =>
            [normalizeSource(source), rowSpan, colSpan]));
    return JSON.stringify([
        kind,
        // A header with a single character cannot have the default alignment.
        columns.map(({ alignment }) => alignment === 'default' ? 'left' : alignment),
        describeRows(head),
        describeRows(body),
        describeRows(foot),
        caption && [normalizeSource(caption.source), caption.attributes]
    ]);
}

function normalizeSource(source: string): string {
    return source === EMPTY_CELL_PLACEHOLDER ? '' : source;
}
