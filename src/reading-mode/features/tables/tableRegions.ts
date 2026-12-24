import type { SourceBlock } from './sourceBlocks';

import { getRawColumn } from '../../../shared/tables/documentTables';

/** Inclusive range of source lines. */
export interface SourceRange {
    lineStart: number;
    lineEnd: number;
}

/** Neighbouring sections which are rendered together, as they share the lines of blocks. */
export interface TableRegion<Section extends SourceRange> extends SourceRange {
    /** Sections which show nothing else than the region. */
    sections: Section[];
    /** The section which has the first lines, but shows those before the region. */
    sharedSection: Section | null;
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
        if (covering.length === 0 || covering[0].lineStart > block.startLine) {
            continue;
        }
        const firstSection = covering[0];
        const isShared = startsWithin(block, firstSection);
        if (isShared) {
            endRegion(regions, firstSection, block.startLine - 1);
            covering.shift();
        }
        if (covering.length === 0 || covering[covering.length - 1].lineEnd < block.endLine) {
            continue;
        }
        const previous = regions[regions.length - 1];
        if (!isShared && previous?.sections.includes(firstSection)) {
            previous.blocks.push(block);
            previous.sections.push(...covering.filter(section => !previous.sections.includes(section)));
            previous.lineEnd = covering[covering.length - 1].lineEnd;
        } else {
            regions.push({
                sections: covering,
                sharedSection: isShared ? firstSection : null,
                blocks: [block],
                lineStart: isShared ? block.startLine : firstSection.lineStart,
                lineEnd: covering[covering.length - 1].lineEnd
            });
        }
    }
    return regions;
}

/** Whether a section has other lines before a block, and only the first ones of that. */
function startsWithin({ startLine, endLine, offset }: SourceBlock, section: SourceRange): boolean {
    return offset === 0 && startLine > section.lineStart && endLine > section.lineEnd;
}

/** Leave the first lines of a section to it, which can have the fence of a div. */
function endRegion<Section extends SourceRange>(
    regions: TableRegion<Section>[],
    section: Section,
    lineEnd: number
): void {
    const previous = regions[regions.length - 1];
    if (previous?.sections.includes(section)) {
        previous.lineEnd = lineEnd;
    } else {
        regions.push({
            sections: [section], sharedSection: null, blocks: [], lineStart: section.lineStart, lineEnd
        });
    }
}

/** Whether a region is nothing but one block outside of quotes and visible list items. */
export function isStandaloneBlock(
    { blocks, lineStart, lineEnd }: Pick<TableRegion<SourceRange>, 'blocks' | keyof SourceRange>,
    documentLines: readonly string[]
): boolean {
    if (blocks.length !== 1) {
        return false;
    }
    const [{ startLine, endLine, offset }] = blocks;
    const firstLine = documentLines[startLine];
    return firstLine.slice(0, getRawColumn(firstLine, offset)).trim() === '' &&
        documentLines.slice(lineStart, lineEnd + 1).every((line, index) => {
            const lineIndex = lineStart + index;
            return line.trim() === '' || (lineIndex >= startLine && lineIndex <= endLine);
        });
}
