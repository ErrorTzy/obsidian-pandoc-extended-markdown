/** Data model shared by the Pandoc table parsers and renderers. */
import type { ElementAttributes } from '../inline/attributes';

export type PandocTableKind = 'pipe' | 'simple' | 'multiline' | 'grid';

export type PandocTableAlignment = 'left' | 'right' | 'center' | 'default';

/** Zero-based location in the lines which were parsed. */
export interface PandocTablePosition {
    line: number;
    column: number;
}

export interface PandocTableColumn {
    alignment: PandocTableAlignment;
    /** Fraction of the text width, or null when Pandoc sizes the column to its content. */
    width: number | null;
}

/**
 * The part of the source which a cell may fill, without borders and separators.
 * Lines are inclusive. Columns exclude the right end; they are string offsets in
 * a pipe table, and display columns in the column-aligned tables.
 */
export interface PandocTableArea {
    top: number;
    bottom: number;
    left: number;
    right: number;
}

export interface PandocTableCell {
    /** Markdown source, with table syntax and layout padding removed. */
    source: string;
    rowSpan: number;
    colSpan: number;
    /**
     * Where each line of `source` starts. Empty if the source has no such cell. Their columns are
     * string offsets in every kind of table, unlike those of `area`.
     */
    positions: PandocTablePosition[];
    /** Null if the source has no such cell. */
    area: PandocTableArea | null;
}

export interface PandocTableCaption {
    source: string;
    attributes: ElementAttributes;
    position: PandocTablePosition;
    startLine: number;
    endLine: number;
}

/** Table grid without its caption, as produced by the syntax-specific parsers. */
export interface PandocTableGrid {
    kind: PandocTableKind;
    columns: PandocTableColumn[];
    head: PandocTableCell[][];
    body: PandocTableCell[][];
    foot: PandocTableCell[][];
    startLine: number;
    endLine: number;
}

export interface PandocTable extends PandocTableGrid {
    caption: PandocTableCaption | null;
    /** Lines of the grid itself, excluding any caption. */
    gridStartLine: number;
    gridEndLine: number;
}

/** Markdown of a cell, a caption, or another part of a note which is rendered like one. */
export interface PandocTableContent {
    source: string;
    blocks: boolean;
    /**
     * Content which is one paragraph is just text in a cell, but not in a fenced div. The first
     * paragraph of others can be text too, as in a definition.
     */
    paragraphs?: 'keep' | 'plain';
}

/** Mirrors the reader extensions which control table syntax. */
export interface PandocTableOptions {
    pipeTables: boolean;
    simpleTables: boolean;
    multilineTables: boolean;
    gridTables: boolean;
    tableCaptions: boolean;
    tableAttributes: boolean;
}

/** Container state which changes where paragraphs and tables may end. */
export interface PandocTableParseContext {
    options: PandocTableOptions;
    /** Whether the lines are inside at least one fenced div. */
    inFencedDiv: boolean;
    /** Whether a list marker ends the current paragraph. */
    listsInterruptParagraphs: boolean;
    /** Whether the lines are in a list item, where a list marker also ends inline code. */
    inList?: boolean;
    /** Whether a blank line follows the final line, as at the end of a document. */
    endsWithBlankLine: boolean;
}

/** Pandoc's default `--columns`, which bounds relative column widths. */
export const PANDOC_TEXT_COLUMNS = 72;

export function createPandocTableCell(
    source: string = '',
    positions: PandocTablePosition[] = [],
    area: PandocTableArea | null = null
): PandocTableCell {
    return { source, rowSpan: 1, colSpan: 1, positions, area };
}

/** Cells in reading order, which is also the order of the rendered elements. */
export function getPandocTableCells(
    { head, body, foot }: Pick<PandocTableGrid, 'head' | 'body' | 'foot'>
): PandocTableCell[] {
    return [...head, ...body, ...foot].flat();
}

/** Only the cells of grid tables contain blocks. */
export function getPandocCellContent(
    { kind }: PandocTable,
    { source }: PandocTableCell
): PandocTableContent {
    return { source, blocks: kind === 'grid' };
}

/** Contents of a table in the order in which they are rendered: its caption, then its cells. */
export function getPandocTableContents(table: PandocTable): PandocTableContent[] {
    const caption = table.caption?.source;
    return [
        ...caption ? [{ source: caption, blocks: false }] : [],
        ...getPandocTableCells(table).map(cell => getPandocCellContent(table, cell))
    ];
}

/**
 * Pandoc renormalizes widths which fill the page, and treats a zero width as
 * content-sized. The order of floating-point operations matches the reader so
 * that rounded percentages agree with its writers.
 */
export function createPandocTableColumns(
    alignments: PandocTableAlignment[],
    widths: number[]
): PandocTableColumn[] {
    const totalWidth = widths.reduce((total, width) => total + width, 0);
    return alignments.map((alignment, index) => {
        const width = totalWidth < 1 ? widths[index] : widths[index] / totalWidth;
        return { alignment, width: width > 0 ? width : null };
    });
}

/** Pandoc omits a header row in which every cell is empty. */
export function normalizeHeaderRows(rows: PandocTableCell[][]): PandocTableCell[][] {
    return rows.filter(row => row.some(cell => cell.source.trim() !== ''));
}

/** Get the alignment of a column from the colons at the ends of its line. */
export function getColonAlignment(left: boolean, right: boolean): PandocTableAlignment {
    if (left && right) {
        return 'center';
    }
    if (left) {
        return 'left';
    }
    return right ? 'right' : 'default';
}
