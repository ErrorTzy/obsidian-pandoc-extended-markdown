/**
 * Finds inline constructs with several lines. What looks like the start of a block on one of
 * these lines is none, as in a formula with a `- b` on its own line.
 */
import type { InlineChunkKind } from '../inline/inlineChunks';

import { findFirstIndex } from '../inline/textSearch';
import { CHUNK_START, InlineChunkReader } from '../inline/inlineChunks';
import { isBlankLine } from './sourceLines';

/** Lines between two blank ones, which end every inline construct. */
interface TextBlock {
    startLine: number;
    endLine: number;
    chunks: InlineChunkReader;
    /** Where each line starts in the text. */
    offsets: number[];
}

/** Many paragraphs of a long note can be in the same block, so only the last one is kept. */
const latestBlocks = new WeakMap<readonly string[], TextBlock>();

/**
 * Find the line which ends a paragraph, but is not in an inline construct.
 * @param findEnd Finds the first line at or after another one which could end the paragraph
 * @param canContain Whether a construct can go on in such a line
 */
export function findEndOutsideChunks(
    lines: readonly string[],
    startLine: number,
    findEnd: (from: number) => number,
    canContain: (kind: InlineChunkKind, line: number) => boolean
): number {
    let end = findEnd(startLine + 1);
    if (isBlankLine(lines[end]) || !lines.slice(startLine, end).some(text => CHUNK_START.test(text))) {
        return end;
    }
    const { chunks, offsets, startLine: blockStart } = getTextBlock(lines, startLine);
    let offset = offsets[startLine - blockStart];
    while (end - blockStart < offsets.length && offset < offsets[end - blockStart]) {
        const chunk = chunks.read(offset);
        if (!chunk || (chunk.end > offsets[end - blockStart] && !canContain(chunk.kind, end))) {
            offset++;
            continue;
        }
        offset = chunk.end;
        if (offset > offsets[end - blockStart]) {
            end = findEnd(blockStart + findFirstIndex(offsets, offset));
        }
    }
    return end;
}

function getTextBlock(lines: readonly string[], line: number): TextBlock {
    const latest = latestBlocks.get(lines);
    if (latest && line >= latest.startLine && line < latest.endLine) {
        return latest;
    }
    let endLine = line;
    const offsets: number[] = [];
    let length = 0;
    while (endLine < lines.length && !isBlankLine(lines[endLine])) {
        offsets.push(length);
        length += lines[endLine].length + 1;
        endLine++;
    }
    const chunks = new InlineChunkReader(lines.slice(line, endLine).join('\n'));
    const block = { startLine: line, endLine, chunks, offsets };
    latestBlocks.set(lines, block);
    return block;
}
