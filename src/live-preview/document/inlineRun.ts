import type { PandocContainerLine } from '../../shared/blocks/blockWalker';

import { getRawColumn } from '../../shared/blocks/sourceLines';
import { BracketReader } from '../../shared/inline/bracketReader';
import { CHUNK_START, getAutolinkEnd, getWikilinkEnd, readInlineChunk } from '../../shared/inline/inlineChunks';
import { findFirstIndex, getLineOffsets } from '../../shared/inline/textSearch';

/** Ranges of a line in their order, which do not overlap. */
interface LiteralRanges {
    starts: number[];
    ends: number[];
}

/** Brackets can be those of a wikilink, or of a link before its target. */
const LITERAL_START = new RegExp(`${CHUNK_START.source}|\\[|\\]\\(`);

/** The lines of a paragraph or the like, in which code and math can go on in the next line. */
export class InlineRun {
    private literals: LiteralRanges[] | null = null;

    constructor(
        private readonly lines: readonly PandocContainerLine[],
        private readonly source: readonly string[]
    ) {}

    /** Whether a range of a line has any code, math, wikilink, link target, or tag, whose text is no Markdown. */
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
        const brackets = new BracketReader(text);
        const targetEnds = new Map<number, number>();
        for (let offset = findLiteralStart(text, 0); offset >= 0;) {
            const chunk = readInlineChunk(text, offset);
            const end = getAutolinkEnd(text, offset) ?? chunk?.end ??
                getWikilinkEnd(text, offset) ?? targetEnds.get(offset) ?? null;
            // The text of a link is Markdown, so that only its target is a literal.
            const textEnd = end === null && text[offset] === '[' ? brackets.getBracketEnd(offset) : null;
            const target = textEnd === null ? null : brackets.readLinkTarget(textEnd);
            if (textEnd !== null && target) {
                targetEnds.set(textEnd, target.end);
            }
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
    if (start < 0) {
        return -1;
    }
    // A target starts after the bracket which was found with it.
    return from + start + (text[from + start] === ']' ? 1 : 0);
}
