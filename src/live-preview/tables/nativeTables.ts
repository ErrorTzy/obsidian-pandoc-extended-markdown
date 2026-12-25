import type { DocumentTable } from '../../shared/document/documentTables';

const NATIVE_ROW = /^\|(?:[^|]+\|)+\s*$/;
const NATIVE_DELIMITER_CELL = /^\s*:?-+:?\s*$/;
const UNESCAPED_PIPE = /(?<!\\)\|/;

/**
 * Whether Obsidian's own table widget shows the same table as Pandoc. Leaving
 * those tables alone keeps its cell editor, which offers more than a static table.
 */
export function isRenderedNatively(
    { table, startLine, endLine, containerColumns }: DocumentTable,
    documentLines: readonly string[]
): boolean {
    if (table.kind !== 'pipe' || table.caption || containerColumns > 0 ||
        table.head.length !== 1 || table.columns.some(column => column.width !== null)) {
        return false;
    }

    const [header, delimiter, ...body] = documentLines.slice(startLine, endLine + 1);
    const rows = [...table.head, ...table.body];
    // GFM ends a table at a blank line, while Pandoc ends it at a line without pipes.
    return (documentLines[endLine + 1] ?? '').trim() === '' &&
        NATIVE_ROW.test(header) && NATIVE_ROW.test(delimiter) &&
        splitNativeRow(header).length === table.columns.length &&
        splitNativeRow(delimiter).length === table.columns.length &&
        splitNativeRow(delimiter).every(cell => NATIVE_DELIMITER_CELL.test(cell)) &&
        [header, ...body].every((line, index) => {
            const cells = splitNativeRow(line);
            return /^\|.*\|\s*$/.test(line) && rows[index]?.every((cell, column) =>
                (cells[column] ?? '').trim() === cell.source);
        });
}

function splitNativeRow(line: string): string[] {
    return line.trim().split(UNESCAPED_PIPE).slice(1, -1);
}
