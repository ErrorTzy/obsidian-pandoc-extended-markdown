import type { SourceBlock } from './sourceBlocks';

import { getRawColumn } from '../../../shared/tables/documentTables';

/** Inclusive range of source lines. */
export interface SourceRange {
    lineStart: number;
    lineEnd: number;
}

/** Neighbouring sections which are rendered together, as they share the lines of blocks. */
export interface TableRegion<Section extends SourceRange> extends SourceRange {
    sections: Section[];
    blocks: SourceBlock[];
}

export function overlapsBlock(
    { lineStart, lineEnd }: SourceRange,
    blocks: readonly SourceBlock[]
): boolean {
    return blocks.some(({ startLine, endLine }) => startLine <= lineEnd && endLine >= lineStart);
}

/**
 * Find the sections which Obsidian made of each block. A block is left out until
 * all of its sections are known, as Obsidian renders long documents step by step.
 */
export function findTableRegions<Section extends SourceRange>(
    blocks: readonly SourceBlock[],
    sections: readonly Section[]
): TableRegion<Section>[] {
    const sorted = [...sections].sort((left, right) => left.lineStart - right.lineStart);
    const regions: TableRegion<Section>[] = [];
    let first = 0;
    for (const block of blocks) {
        while (first < sorted.length && sorted[first].lineEnd < block.startLine) {
            first++;
        }
        let end = first;
        while (end < sorted.length && sorted[end].lineStart <= block.endLine) {
            end++;
        }
        const covering = sorted.slice(first, end);
        if (covering.length === 0 || covering[0].lineStart > block.startLine ||
            covering[covering.length - 1].lineEnd < block.endLine) {
            continue;
        }
        const previous = regions[regions.length - 1];
        if (previous?.sections.includes(covering[0])) {
            previous.blocks.push(block);
            previous.sections.push(...covering.filter(section => !previous.sections.includes(section)));
            previous.lineEnd = covering[covering.length - 1].lineEnd;
        } else {
            regions.push({
                sections: covering,
                blocks: [block],
                lineStart: covering[0].lineStart,
                lineEnd: covering[covering.length - 1].lineEnd
            });
        }
    }
    return regions;
}

/** Whether a region is nothing but one block outside of quotes and visible list items. */
export function isStandaloneBlock(
    { blocks, lineStart, lineEnd }: Pick<TableRegion<SourceRange>, 'blocks' | keyof SourceRange>,
    documentLines: readonly string[]
): boolean {
    const [{ startLine, endLine, offset }] = blocks;
    const firstLine = documentLines[startLine];
    return blocks.length === 1 &&
        firstLine.slice(0, getRawColumn(firstLine, offset)).trim() === '' &&
        documentLines.slice(lineStart, lineEnd + 1).every((line, index) => {
            const lineIndex = lineStart + index;
            return line.trim() === '' || (lineIndex >= startLine && lineIndex <= endLine);
        });
}
