/**
 * Converts between the source of a table cell and the text shown while editing
 * it. The text has no syntax which only serves the layout of the table: wrapped
 * lines are joined, and separators within the text are not escaped.
 */
import type { PandocBlockOptions } from '../../blocks/blockWalker';
import type { PandocTablePosition } from '../types';

import { walkPandocBlocks } from '../../blocks/blockWalker';
import { createFragmentLines } from '../../document/documentTables';
import { readInlineChunk } from '../../inline/inlineChunks';

/** Stands for an empty cell where Pandoc would otherwise not read a cell at all. */
export const EMPTY_CELL_PLACEHOLDER = '&nbsp;';

const HTML_BREAK = /^<br>/i;
const TRAILING_BACKSLASHES = /\\+$/;

/** A piece of text which is literally present in the source. */
export interface TextSpan {
    offset: number;
    length: number;
    position: PandocTablePosition;
}

export interface TableCellText {
    text: string;
    spans: TextSpan[];
}

class CellTextBuilder implements TableCellText {
    text = '';
    readonly spans: TextSpan[] = [];

    add(text: string, position: PandocTablePosition, length = text.length): void {
        const offset = this.text.length;
        const previous = this.spans[this.spans.length - 1];
        const continues = previous && previous.position.line === position.line &&
            previous.offset + previous.length === offset &&
            previous.position.column + previous.length === position.column;
        if (continues) {
            previous.length += length;
        } else {
            this.spans.push({ offset, length, position });
        }
        this.text += text;
    }
}

/** Read a cell whose content is on one line, apart from code spans across lines. */
export function readLineText(
    source: string,
    positions: PandocTablePosition[],
    unescapePipes: boolean
): TableCellText {
    const builder = new CellTextBuilder();
    if (source === '' || source === EMPTY_CELL_PLACEHOLDER) {
        builder.add('', positions[0]);
        return builder;
    }
    let line = 0;
    let lineStart = 0;
    const getPosition = (offset: number): PandocTablePosition => ({
        line: positions[line].line,
        column: positions[line].column + offset - lineStart
    });
    const addLiteral = (start: number, end: number): void => {
        source.slice(start, end).split('\n').forEach((text, index) => {
            if (index > 0) {
                line++;
                lineStart = source.indexOf('\n', lineStart) + 1;
                builder.text += ' ';
            }
            builder.add(text, getPosition(Math.max(start, lineStart)));
        });
    };
    for (let offset = 0; offset < source.length;) {
        const lineBreak = source.slice(offset).match(HTML_BREAK)?.[0];
        if (lineBreak) {
            builder.add('\n', getPosition(offset), 0);
            offset += lineBreak.length;
        } else if (unescapePipes && source.startsWith('\\|', offset)) {
            builder.add('|', getPosition(offset + 1));
            offset += 2;
        } else {
            const end = readInlineChunk(source, offset)?.end ?? offset + 1;
            addLiteral(offset, end);
            offset = end;
        }
    }
    return builder;
}

/** Read one inline sequence, wrapped across several lines. */
export function readWrappedText(
    source: string,
    positions: PandocTablePosition[]
): TableCellText {
    const builder = new CellTextBuilder();
    if (source === EMPTY_CELL_PLACEHOLDER) {
        builder.add('', positions[0]);
        return builder;
    }
    const lines = source.split('\n');
    lines.forEach((line, index) => {
        const hasBreak = index < lines.length - 1 && endsWithBreak(line);
        const indentation = line.length - line.trimStart().length;
        const text = (hasBreak ? line.slice(0, -1) : line).trim();
        const { line: sourceLine, column } = positions[index];
        builder.add(text, { line: sourceLine, column: column + indentation });
        if (index < lines.length - 1) {
            builder.text += hasBreak ? '\n' : ' ';
        }
    });
    return builder;
}

/** Read blocks, joining the lines of each paragraph. */
export function readBlockText(
    source: string,
    positions: PandocTablePosition[],
    options: PandocBlockOptions
): TableCellText {
    const lines = source.split('\n');
    /** Lines which continue a paragraph, with the column where their text starts. */
    const continuations = new Map<number, number>();
    walkPandocBlocks(
        createFragmentLines(lines),
        options,
        {
            onParagraph: (container, start, end) => {
                container.lines.slice(start + 1, end + 1).forEach(({ text, line, offset }) => {
                    if (!endsWithBreak(lines[line - 1])) {
                        continuations.set(line, offset + text.length - text.trimStart().length);
                    }
                });
            }
        }
    );

    const builder = new CellTextBuilder();
    lines.forEach((line, index) => {
        const column = continuations.get(index);
        if (index > 0) {
            builder.text += column === undefined ? '\n' : ' ';
        }
        builder.add(line.slice(column ?? 0), {
            line: positions[index].line,
            column: positions[index].column + (column ?? 0)
        });
    });
    return builder;
}

/** An odd number of backslashes at the end of a line leaves one which breaks it. */
function endsWithBreak(line: string): boolean {
    return (line.match(TRAILING_BACKSLASHES)?.[0].length ?? 0) % 2 === 1;
}

/** Write text on a single line, with tags for line breaks. */
export function writeLineSource(text: string, escapePipes: boolean): string {
    const trimmed = text.trim();
    let source = '';
    for (let offset = 0; offset < trimmed.length;) {
        const character = trimmed[offset];
        const chunk = readInlineChunk(trimmed, offset);
        if (chunk) {
            source += trimmed.slice(offset, chunk.end).replace(/\s*\n\s*/g, ' ');
            offset = chunk.end;
        } else {
            if (character === '\n') {
                source += '<br>';
            } else {
                source += character === '|' && escapePipes ? '\\|' : character;
            }
            offset++;
        }
    }
    return source;
}

/** Write an inline sequence, whose line breaks need a backslash. */
export function writeBreakingLines(text: string): string[] {
    const lines = text.trim().split('\n').map(line => line.trim());
    return lines.map((line, index) =>
        index === lines.length - 1 || endsWithBreak(line) ? line : `${line}\\`);
}

/** Position in the source of an offset in the text. */
export function getSourcePosition(
    { spans }: TableCellText,
    offset: number
): PandocTablePosition {
    const span = [...spans].reverse().find(candidate => candidate.offset <= offset) ?? spans[0];
    return {
        line: span.position.line,
        column: span.position.column +
            Math.max(0, Math.min(offset - span.offset, span.length))
    };
}

/** Offset in the text of a source position, or null if it is not in the text. */
export function getTextOffset(
    { spans }: TableCellText,
    { line, column }: PandocTablePosition
): number | null {
    const candidates = spans.filter(span => span.position.line === line);
    const span = candidates.find(({ position, length }) =>
        position.column <= column && column <= position.column + length);
    return span ? span.offset + column - span.position.column : null;
}
