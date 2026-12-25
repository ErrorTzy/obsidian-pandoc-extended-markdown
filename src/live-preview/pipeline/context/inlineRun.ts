import type { PandocContainerLine } from '../../../shared/tables/blockWalker';

import { getRawColumn } from '../../../shared/tables/documentTables';
import { CHUNK_START, getWikilinkEnd, readInlineChunk } from '../../../shared/tables/inlineChunks';
import { findFirstIndex, getLineOffsets } from '../../../shared/utils/textSearch';

/** Ranges of a line in their order, which do not overlap. */
interface LiteralRanges {
    starts: number[];
    ends: number[];
}

const LITERAL_START = new RegExp(`${CHUNK_START.source}|\\[\\[`);

/** The lines of a paragraph or the like, in which code and math can go on in the next line. */
export class InlineRun {
    private literals: LiteralRanges[] | null = null;

    constructor(
        private readonly lines: readonly PandocContainerLine[],
        private readonly source: readonly string[]
    ) {}

    /** Whether a range of a line has any code, math, wikilink, or tag, whose text is no Markdown. */
    hasLiteral(runLine: number, from: number, to: number): boolean {
        this.literals ??= this.readLiterals();
        const { starts, ends } = this.literals[runLine];
        const next = findFirstIndex(ends, from + 1);
        return next < starts.length && starts[next] < to;
    }

    private readLiterals(): LiteralRanges[] {
        const literals = this.lines.map((): LiteralRanges => ({ starts: [], ends: [] }));
        const text = this.lines.map(line => line.text).join('\n');
        const lineOffsets = getLineOffsets(text);
        for (let offset = findLiteralStart(text, 0); offset >= 0;) {
            const chunk = readInlineChunk(text, offset);
            const end = chunk?.end ?? getWikilinkEnd(text, offset);
            // Each syntax reads backslashes on its own, as they can be a part of it.
            if (end !== null && chunk?.kind !== 'escape') {
                this.addLiteral(literals, lineOffsets, offset, end);
            }
            offset = findLiteralStart(text, end ?? offset + 1);
        }
        return literals;
    }

    private addLiteral(literals: LiteralRanges[], lineOffsets: number[], start: number, end: number): void {
        const firstLine = findFirstIndex(lineOffsets, start + 1) - 1;
        for (let index = firstLine; index < lineOffsets.length && lineOffsets[index] < end; index++) {
            const { line, offset, text } = this.lines[index];
            const getColumn = (position: number): number => getRawColumn(this.source[line],
                offset + Math.min(Math.max(position - lineOffsets[index], 0), text.length));
            literals[index].starts.push(getColumn(start));
            literals[index].ends.push(getColumn(end));
        }
    }
}

function findLiteralStart(text: string, from: number): number {
    const start = text.slice(from).search(LITERAL_START);
    return start < 0 ? -1 : from + start;
}
