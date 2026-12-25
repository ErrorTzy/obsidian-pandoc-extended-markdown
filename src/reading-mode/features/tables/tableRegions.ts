import type { SourceBlock, SourceRange } from './sourceBlocks';

import { getRawColumn } from '../../../shared/tables/documentTables';

/** Neighbouring sections which are rendered together, as they share the lines of blocks. */
export interface TableRegion<Section extends SourceRange> extends SourceRange {
    /** Sections which show nothing else than the region. */
    sections: Section[];
    /** The section which has the first lines, but shows those before the region. */
    sharedSection: Section | null;
    blocks: SourceBlock[];
}

/** Get the items with some lines of a range, all of which are in the order of their lines. */
export function getOverlapping<Item extends SourceRange>(
    items: readonly Item[],
    { lineStart, lineEnd }: SourceRange
): Item[] {
    const first = countWhile(items, item => item.lineEnd < lineStart);
    return items.slice(first, Math.max(first, countWhile(items, item => item.lineStart <= lineEnd)));
}

/** Find the region which has a section, without going through all others of a long note. */
export function findRegionOf<Section extends SourceRange>(
    section: Section,
    blocks: readonly SourceBlock[],
    sections: readonly Section[]
): TableRegion<Section> | undefined {
    // Blocks in the same section have one region together.
    let near = getOverlapping(blocks, section);
    let nearSections: Section[];
    let count: number;
    do {
        count = near.length;
        nearSections = getOverlapping(sections, getHull(near));
        near = getOverlapping(blocks, getHull(nearSections));
    } while (near.length > count);
    return findTableRegions(near, nearSections).find(region => region.sections.includes(section));
}

/**
 * Find the sections which Obsidian made of each block. A block is left out until
 * all of its sections are known, as Obsidian renders long documents step by step.
 */
export function findTableRegions<Section extends SourceRange>(
    blocks: readonly SourceBlock[],
    /** All known sections, in the order of their lines. */
    sections: readonly Section[]
): TableRegion<Section>[] {
    const regions: TableRegion<Section>[] = [];
    let first = 0;
    for (const block of blocks) {
        while (first < sections.length && sections[first].lineEnd < block.lineStart) {
            first++;
        }
        let end = first;
        while (end < sections.length && sections[end].lineStart <= block.lineEnd) {
            end++;
        }
        const covering = sections.slice(first, end);
        if (covering.length === 0 || covering[0].lineStart > block.lineStart) {
            continue;
        }
        const firstSection = covering[0];
        const isShared = startsWithin(block, firstSection);
        if (isShared) {
            endRegion(regions, firstSection, block.lineStart - 1);
            covering.shift();
        }
        if (covering.length === 0 || covering[covering.length - 1].lineEnd < block.lineEnd) {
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
                lineStart: isShared ? block.lineStart : firstSection.lineStart,
                lineEnd: covering[covering.length - 1].lineEnd
            });
        }
    }
    return regions;
}

/** Whether a section has other lines before a block, and only the first ones of that. */
function startsWithin({ lineStart, lineEnd, offset }: SourceBlock, section: SourceRange): boolean {
    return offset === 0 && lineStart > section.lineStart && lineEnd > section.lineEnd;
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
    const [block] = blocks;
    const firstLine = documentLines[block.lineStart];
    return firstLine.slice(0, getRawColumn(firstLine, block.offset)).trim() === '' &&
        documentLines.slice(lineStart, lineEnd + 1).every((line, index) => {
            const lineIndex = lineStart + index;
            return line.trim() === '' || (lineIndex >= block.lineStart && lineIndex <= block.lineEnd);
        });
}

function getHull(items: readonly SourceRange[]): SourceRange {
    return { lineStart: items[0].lineStart, lineEnd: items[items.length - 1].lineEnd };
}

/** Count the first items for which a condition holds, which holds for none of the others. */
function countWhile<Item>(items: readonly Item[], holds: (item: Item) => boolean): number {
    let low = 0;
    let high = items.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (holds(items[middle])) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}
