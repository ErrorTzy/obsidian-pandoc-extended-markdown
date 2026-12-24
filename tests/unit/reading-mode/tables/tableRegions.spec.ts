import type { SourceBlock } from '../../../../src/reading-mode/features/tables/sourceBlocks';
import type { SourceRange } from '../../../../src/reading-mode/features/tables/tableRegions';

import { findTableRegions, isStandaloneBlock } from '../../../../src/reading-mode/features/tables/tableRegions';
import { getTableSource } from '../../../../src/reading-mode/features/tables/tableSource';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';

const CONFIG = createProcessorConfig({}, normalizeSettings({}));

function getBlocks(lines: string[]): SourceBlock[] {
    return getTableSource(lines.join('\n'), CONFIG).blocks;
}

function section(lineStart: number, lineEnd = lineStart): SourceRange {
    return { lineStart, lineEnd };
}

const SIMPLE = ['A    B', '---  ---', '1    2'];

describe('regions of rendered sections', () => {
    it('collects all sections which Obsidian made of a table', () => {
        const blocks = getBlocks(['text', '', ...SIMPLE, '', ': Caption', '', 'end']);
        const sections = [section(0), section(2), section(3), section(4), section(6), section(8)];

        const [region, ...others] = findTableRegions(blocks, [...sections].reverse());

        expect(others).toEqual([]);
        expect(region.sections).toEqual(sections.slice(1, 5));
        expect(region).toMatchObject({ lineStart: 2, lineEnd: 6 });
    });

    it.each([
        ['first', [section(1), section(2), section(4)]],
        ['last', [section(0), section(1), section(2)]]
    ])('waits for the %s section of a table', (_name, sections) => {
        const blocks = getBlocks([...SIMPLE, '', ': Caption']);

        expect(findTableRegions(blocks, sections)).toEqual([]);
    });

    it('joins tables which share a section', () => {
        const table = SIMPLE.map(line => `  ${line}`);
        const blocks = getBlocks(['- a', '', ...table, '', '  b', '', ...table]);

        const regions = findTableRegions(blocks, [section(0, 10)]);

        expect(regions).toHaveLength(1);
        expect(regions[0].blocks).toHaveLength(2);
    });

    it('keeps tables in different sections apart', () => {
        const blocks = getBlocks([...SIMPLE, '', ...SIMPLE]);
        const sections = [0, 1, 2, 4, 5, 6].map(line => section(line));

        expect(findTableRegions(blocks, sections).map(region => region.sections))
            .toEqual([sections.slice(0, 3), sections.slice(3)]);
    });
});

describe('standalone tables', () => {
    it.each([
        ['a table with blank lines around it', ['', ...SIMPLE, ''], true],
        ['an indented table', SIMPLE.map(line => `  ${line}`), true],
        ['a table followed by text', ['| a | b |', '|---|---|', '| 1 | 2 |', 'text'], false],
        ['a table in a quote', SIMPLE.map(line => `> ${line}`), false],
        ['a table in a list item', ['- a', '', ...SIMPLE.map(line => `  ${line}`)], false]
    ])('recognizes %s', (_name, lines, expected) => {
        const blocks = getBlocks(lines);

        expect(blocks).toHaveLength(1);
        expect(isStandaloneBlock({ blocks, lineStart: 0, lineEnd: lines.length - 1 }, lines))
            .toBe(expected);
    });
});

describe('blocks of a source text', () => {
    it('renders a definition list as a whole if a body contains a table', () => {
        const [block, ...others] = getBlocks([
            'text', '', 'term', '', ':   body', '', ...SIMPLE.map(line => `    ${line}`), '', 'end'
        ]);

        expect(others).toEqual([]);
        expect(block).toMatchObject({ startLine: 2, endLine: 8 });
        expect(block.content).toHaveProperty('definitions');
    });

    it('leaves definition lists without tables to their own processor', () => {
        expect(getBlocks(['term', ':   body', '', ...SIMPLE])).toHaveLength(1);
        expect(getBlocks(['term', ':   body'])).toEqual([]);
    });

    it('lists the text of footnotes with tables', () => {
        const { blocks, notes } = getTableSource([
            'x[^a] y[^b]', '', '[^a]: First', '', ...SIMPLE.map(line => `    ${line}`), '', '[^b]: Second'
        ].join('\n'), CONFIG);

        expect(blocks).toEqual([]);
        expect(notes).toEqual([{ label: 'a', line: 2, text: ['First', '', ...SIMPLE, ''].join('\n') }]);
    });

    it('parses a text again when settings change', () => {
        const text = SIMPLE.join('\n');

        expect(getTableSource(text, CONFIG)).toBe(getTableSource(text, CONFIG));
        expect(getTableSource(text, { ...CONFIG, enableSimpleTables: false }).blocks).toEqual([]);
    });
});
