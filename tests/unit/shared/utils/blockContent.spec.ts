import { BlockContent } from '../../../../src/shared/utils/blockContent';

describe('BlockContent', () => {
    it('has the lines of the blocks in it', () => {
        const outer = BlockContent.start();
        outer.addLine('one');
        const inner = BlockContent.start(outer);
        inner.addLine('');
        expect(inner.hasText).toBe(false);
        inner.addLine('  two');
        inner.end();
        outer.addLine('three');
        outer.end();
        outer.addLine('after');

        expect(inner.text).toBe('two');
        expect(outer.text).toBe('one\n\n  two\nthree');
        expect([outer.hasText, inner.hasText]).toEqual([true, true]);
    });

    it('keeps each line once, however many blocks are around it', () => {
        const blocks = [BlockContent.start()];
        for (let depth = 1; depth < 3000; depth++) {
            blocks[depth - 1].addLine(`line ${depth}`);
            blocks.push(BlockContent.start(blocks[depth - 1]));
        }
        const { lines } = blocks[2999] as unknown as { lines: { texts: string[] } };

        expect(lines.texts).toHaveLength(2999);
        expect(blocks[2998].text).toBe('line 2999');
    });
});
