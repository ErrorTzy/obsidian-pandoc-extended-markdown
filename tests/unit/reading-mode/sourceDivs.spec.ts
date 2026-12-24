import { readSourceDivs } from '../../../src/reading-mode/features/fenced-divs/sourceDivs';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';

const config = createProcessorConfig({}, normalizeSettings({}));

/** Get the lines and depths of the divs in a text. Pandoc finds the same ones. */
const readDivs = (text: string): [start: number, end: number, depth: number][] =>
    readSourceDivs(text, config).divs.map(({ startLine, endLine, depth }) => [startLine, endLine, depth]);

describe('fenced divs in the source', () => {
    it('are nested, and end with the note if they are not closed', () => {
        expect(readDivs('::: a\n\nx\n\n::: b\ny\n:::\n:::\n::: c\nz')).toEqual([[0, 7, 0], [4, 6, 1], [8, 9, 0]]);
        expect(readDivs('::: a\n::: b\nx')).toEqual([[0, 2, 0], [1, 2, 1]]);
    });

    it('do not start in a paragraph, but end one', () => {
        expect(readDivs('x\n::: a\ny\n:::')).toEqual([]);
        expect(readDivs('::: a\nx\n::: b\n:::\ny')).toEqual([[0, 3, 0]]);
        expect(readDivs('::: a\n- x\n:::\n- y')).toEqual([[0, 2, 0]]);
    });

    it('do not end in code and HTML comments', () => {
        for (const [start, end] of [['```', '```'], ['<!--', '-->']]) {
            expect(readDivs(`::: a\n\n${start}\n:::\n${end}\n\n:::\n\nx`)).toEqual([[0, 6, 0]]);
        }
        // Only Obsidian has comments like these.
        expect(readDivs('::: a\n\n%%\n:::\n%%')).toEqual([[0, 3, 0]]);
    });

    it('have the title and number which references show', () => {
        const div = (id: string): string => `::: {.theorem #${id} title="Theorem &"}\nin ${id}\n:::\n`;
        const { divs, fences, labels } = readSourceDivs([div('a'), div('b'), div('a')].join('\n'), config);

        expect(divs.map(({ reference }) => reference.blockTitleText)).toEqual(['Theorem 1', 'Theorem 2', 'Theorem 3']);
        expect(Array.from(labels, ([id, { content, referenceText }]) => [id, referenceText, content]))
            .toEqual([['a', 'Theorem 1', 'in a'], ['b', 'Theorem 2', 'in b']]);
        expect(Array.from(fences.keys())).toEqual([0, 2, 4, 6, 8, 10]);
    });

    it('are not read if they are turned off', () => {
        expect(readSourceDivs('::: a\nx\n:::', { ...config, enableFencedDivs: false }).divs).toEqual([]);
        expect(readSourceDivs('::: {#a}\nx\n:::', { ...config, enableFencedDivExtras: false }).labels.size).toBe(0);
    });
});
