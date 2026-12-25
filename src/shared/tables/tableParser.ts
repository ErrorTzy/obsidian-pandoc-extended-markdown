import type { PandocTable, PandocTableGrid, PandocTableParseContext } from './types';

import { parseMultilineTable, parseSimpleTable } from './dashTable';
import { parseGridTable } from './gridTable';
import { parsePipeTable } from './pipeTable';
import { skipBlankLines } from '../blocks/sourceLines';
import { parseTableCaption } from './tableCaption';

/**
 * Parse a table block, with an optional caption on either side, starting on an
 * exact line. Alternatives are tried in the order of Pandoc's Markdown reader.
 */
export function parsePandocTable(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext
): PandocTable | null {
    const leadingCaption = parseTableCaption(lines, startLine, context);
    const grid = parseTableGrid(
        lines,
        leadingCaption ? skipBlankLines(lines, leadingCaption.endLine + 1) : startLine,
        context
    );
    if (!grid) {
        return null;
    }

    const caption = leadingCaption ??
        parseTableCaption(lines, skipBlankLines(lines, grid.endLine + 1), context);
    return {
        ...grid,
        caption,
        startLine,
        endLine: Math.max(grid.endLine, caption?.endLine ?? grid.endLine),
        gridStartLine: grid.startLine,
        gridEndLine: grid.endLine
    };
}

function parseTableGrid(
    lines: string[],
    startLine: number,
    context: PandocTableParseContext
): PandocTableGrid | null {
    if (startLine >= lines.length) {
        return null;
    }
    const { options } = context;
    return (options.pipeTables ? parsePipeTable(lines, startLine) : null) ??
        (options.multilineTables
            ? parseMultilineTable(lines, startLine, context, { headless: false })
            : null) ??
        (options.simpleTables
            ? parseSimpleTable(lines, startLine, context, { headless: true }) ??
                parseSimpleTable(lines, startLine, context, { headless: false })
            : null) ??
        (options.multilineTables
            ? parseMultilineTable(lines, startLine, context, { headless: true })
            : null) ??
        (options.gridTables ? parseGridTable(lines, startLine) : null);
}
