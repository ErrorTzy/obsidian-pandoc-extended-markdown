import { CodeRegion } from '../../../shared/types/codeTypes';

import { findFirstIndex } from '../../../shared/utils/textSearch';

const indexes = new WeakMap<readonly CodeRegion[], CodeRegionIndex>();

/**
 * Finds the regions around a position without going through all of them, which takes long if a
 * document has many and each of its lines is checked. The regions must not change afterwards.
 */
export class CodeRegionIndex {
    private readonly all: RegionList;
    private readonly blocks: RegionList;
    /** Where the first code block with each end starts. */
    private readonly blockStarts = new Map<number, number>();

    private constructor(regions: readonly CodeRegion[]) {
        const blocks = regions.filter(({ type }) => type === 'codeblock');
        this.all = new RegionList(regions);
        this.blocks = new RegionList(blocks);
        blocks.forEach(({ from, to }) => {
            this.blockStarts.set(to, Math.min(from, this.blockStarts.get(to) ?? from));
        });
    }

    static of(regions: readonly CodeRegion[]): CodeRegionIndex {
        let index = indexes.get(regions);
        if (!index) {
            index = new CodeRegionIndex(regions);
            indexes.set(regions, index);
        }
        return index;
    }

    /** Whether one code block has the whole range. */
    isInCodeBlock(from: number, to: number): boolean {
        return this.blocks.getLastEnd(from) >= to;
    }

    /** Whether a line is the last one of a code block. */
    isCodeBlockEnd({ from, to }: { from: number; to: number }): boolean {
        return (this.blockStarts.get(to) ?? Infinity) <= from;
    }

    overlaps(from: number, to: number): boolean {
        return this.all.getLastEnd(to - 1) > from;
    }
}

class RegionList {
    private readonly starts: number[];
    /** The last end of all regions up to each one, as regions can be in each other. */
    private readonly lastEnds: number[] = [];

    constructor(regions: readonly CodeRegion[]) {
        const sorted = [...regions].sort((left, right) => left.from - right.from);
        this.starts = sorted.map(({ from }) => from);
        sorted.forEach(({ to }, index) => {
            this.lastEnds.push(Math.max(to, this.lastEnds[index - 1] ?? -1));
        });
    }

    /** Get the last end of all regions which start at a position or before it. */
    getLastEnd(position: number): number {
        const count = findFirstIndex(this.starts, position + 1);
        return this.lastEnds[count - 1] ?? -1;
    }
}
