import type { CodeRegion } from '../../../src/shared/types/codeTypes';

import { CodeRegionIndex } from '../../../src/live-preview/pipeline/utils/codeRegionIndex';

describe('CodeRegionIndex', () => {
    // Regions can touch, be in each other, and have the same start or end.
    const regions: CodeRegion[] = [
        { from: 20, to: 30, type: 'codeblock' },
        { from: 2, to: 5, type: 'inline-code' },
        { from: 5, to: 8, type: 'inline-code' },
        { from: 22, to: 24, type: 'inline-code' },
        { from: 25, to: 30, type: 'codeblock' },
        { from: 40, to: 40, type: 'codeblock' }
    ];
    const positions = Array.from({ length: 45 }, (_, position) => position);
    const ranges = positions.flatMap(from =>
        positions.filter(to => to >= from).map(to => ({ from, to })));
    const index = CodeRegionIndex.of(regions);
    const blocks = regions.filter(({ type }) => type === 'codeblock');

    it('is only created once for the same regions', () => {
        expect(CodeRegionIndex.of(regions)).toBe(index);
        expect(CodeRegionIndex.of([...regions])).not.toBe(index);
    });

    it('finds the same as a search through all regions', () => {
        ranges.filter(({ from, to }) => to > from).forEach(({ from, to }) => {
            expect(index.overlaps(from, to))
                .toBe(regions.some(region => region.from < to && region.to > from));
        });
        ranges.forEach(range => {
            const { from, to } = range;
            expect(index.isInCodeBlock(from, to))
                .toBe(blocks.some(block => block.from <= from && block.to >= to));
            expect(index.isCodeBlockEnd(range))
                .toBe(blocks.some(block => block.from <= from && block.to === to));
        });
    });
});
