import type { TableCellIndex } from '../../../../src/shared/tables/editing/tableEditor';

import { locateCell } from '../../../../src/shared/tables/editing/cellLocation';
import { getSourcePosition, getTextOffset } from '../../../../src/shared/tables/editing/cellText';
import { getPandocTableCells } from '../../../../src/shared/tables/types';
import { openTable, readPandocTableCases, replaceTableLines } from '../../../fixtures/pandocTables';

const PIPE = ['| a | b |', '|---|---|', '| 1 | 2 |'];
const SIMPLE = ['  Right     Left', '-------     ------', '     12     12', '    123     123'];
const MULTILINE = [
    '-------------------------',
    'Name         Text',
    '------------ ------------',
    'First        Spans two',
    '             lines',
    '',
    'Second       Short',
    '-------------------------'
];
const GRID = [
    '+-----+-----+',
    '| a   | b   |',
    '+=====+====:+',
    '| c   | d   |',
    '|     +-----+',
    '|     | e   |',
    '+-----+-----+'
];

function write(lines: string[], index: TableCellIndex, text: string): string[] | null {
    return openTable(lines.join('\n')).editor.write(index, text);
}

function read(lines: string[], index: TableCellIndex): string | undefined {
    return openTable(lines.join('\n')).editor.read(index)?.text;
}

describe('Table editing', () => {
    describe('reading a cell', () => {
        it('leaves out syntax which only serves the table', () => {
            expect(read(['| a | b |', '|---|---|', '| 1 \\| 2<br>3 | `x` |'], 2)).toBe('1 | 2\n3');
        });

        it('joins wrapped lines, but keeps breaks', () => {
            expect(read(MULTILINE, 3)).toBe('Spans two lines');
            expect(read(MULTILINE.map(line => line.replace('two', 'two\\')), 3))
                .toBe('Spans two\nlines');
        });

        it('keeps the lines of blocks in a grid table', () => {
            const table = ['+---------+', '| one     |', '| two     |', '|         |', '| - x     |',
                '| - y     |', '+---------+'];

            expect(read(table, 0)).toBe('one two\n\n- x\n- y');
        });

        it('shows no placeholder in an empty cell', () => {
            expect(read(['| a |', '|---|', '| &nbsp; |'], 1)).toBe('');
        });

        it('maps offsets in the text to the source and back', () => {
            const { editor } = openTable(MULTILINE.join('\n'));
            const text = editor.read(3)!;

            expect(getSourcePosition(text, 'Spans two l'.length)).toEqual({ line: 4, column: 14 });
            expect(getTextOffset(text, { line: 4, column: 14 })).toBe('Spans two l'.length);
            expect(getTextOffset(text, { line: 4, column: 2 })).toBeNull();
        });
    });

    describe('writing a cell', () => {
        it.each<[string, string[], TableCellIndex, string, string[]]>([
            ['reuses the padding of a pipe table', ['| a   |', '|-----|', '| 1   |'], 1, '123',
                ['| a   |', '|-----|', '| 123 |']],
            ['escapes pipes and line breaks', PIPE, 3, 'x | y\nz',
                ['| a | b |', '|---|---|', '| 1 | x \\| y<br>z |']],
            ['adds a cell which a row leaves out', ['a | b', '--|--', '1 |'], 3, 'x',
                ['a | b', '--|--', '1 | x']],
            ['keeps the alignment of a simple table', SIMPLE, 2, '1234',
                ['  Right     Left', '-------     ------', '   1234     12', '    123     123']],
            // Text above the first dash would turn right alignment into the default one.
            ['widens a column of a simple table', SIMPLE, 0, 'A long header', [
                ' A long header     Left',
                '--------------     ------',
                '            12     12',
                '           123     123'
            ]],
            ['wraps text in a multiline table', MULTILINE, 5, 'Now it needs another line', [
                ...MULTILINE.slice(0, 6),
                'Second       Now it needs',
                '             another line',
                '-------------------------'
            ]],
            ['adds lines to a row of a grid table', GRID, 3, '- x\n- y', [
                ...GRID.slice(0, 3),
                '| c   | - x |',
                '|     | - y |',
                ...GRID.slice(4)
            ]],
            ['widens a column of a grid table', GRID, 4, 'wider', [
                '+-----+-------+',
                '| a   | b     |',
                '+=====+======:+',
                '| c   | d     |',
                '|     +-------+',
                '|     | wider |',
                '+-----+-------+'
            ]],
            ['keeps a space before a border', GRID, 4, 'four', [
                '+-----+------+',
                '| a   | b    |',
                '+=====+=====:+',
                '| c   | d    |',
                '|     +------+',
                '|     | four |',
                '+-----+------+'
            ]],
            ['aligns wide characters', GRID, 1, '漢', [
                GRID[0], '| a   | 漢  |', ...GRID.slice(2)
            ]],
            ['breaks lines of a caption', [...PIPE, '', ': Text'], 'caption',
                'Text\nmore', [...PIPE, '', ': Text\\', 'more']]
        ])('%s', (_name, lines, index, text, expected) => {
            expect(write(lines, index, text)).toEqual(expected);
        });

        it('returns to the previous layout for the previous text', () => {
            const { editor } = openTable(GRID.join('\n'));

            expect(editor.write(4, 'much wider')).not.toEqual(GRID);
            expect(editor.write(4, 'e')).toEqual(GRID);
        });

        it('marks the first cell of a row so that an empty one is still read', () => {
            const lines = write(['a   b', '--- ---', '1', '2   3'], 2, '')!;

            expect(lines).toHaveLength(4);
            expect(read(lines, 2)).toBe('');
            expect(read(lines, 4)).toBe('2');
        });

        it('keeps an emptied caption, so that it can be filled again', () => {
            const lines = write([...PIPE, '', ': Text'], 'caption', '')!;

            expect(lines).toEqual([...PIPE, '', ': &nbsp;']);
            expect(read(lines, 'caption')).toBe('');
        });
    });

    describe('recorded tables', () => {
        // Rows whose lines Pandoc joins in an irregular way cannot always be written back.
        const irregular = ['ml cell gap', 'ml cell lead2'];
        const cases = readPandocTableCases().filter(({ name, html }) =>
            html.includes('<t') && !irregular.includes(name));

        it.each(cases)('changes only the edited cell of "$name"', ({ markdown }) => {
            const { editor, map } = openTable(markdown);
            const getSources = ({ cells }: typeof editor): string[] =>
                cells.map(({ source }) => source.replace(/^&nbsp;$/, ''));
            const sources = getSources(editor);

            editor.cells.forEach((_cell, index) => {
                const lines = editor.write(index, 'new text');
                expect(lines).not.toBeNull();
                const edited = openTable(replaceTableLines(markdown, map, lines!)).editor;
                expect(edited.read(index)?.text).toBe('new text');
                expect(getSources(edited).filter((_source, other) => other !== index))
                    .toEqual(sources.filter((_source, other) => other !== index));
            });
        });
    });

    describe('adding a row', () => {
        it.each<[string, string[], number, string[]]>([
            ['a pipe table', PIPE, 1, [...PIPE, '|   |   |']],
            ['the header of a pipe table', PIPE, 0,
                [...PIPE.slice(0, 2), '|   |   |', PIPE[2]]],
            ['a grid table', GRID, 2, [...GRID, '|     |     |', '+-----+-----+']]
        ])('adds an empty row below a row of %s', (_name, lines, row, expected) => {
            expect(openTable(lines.join('\n')).editor.insertRow(row)).toEqual(expected);
        });

        it.each([['simple', SIMPLE], ['multiline', MULTILINE]])(
            'adds an empty row to a %s table',
            (_name, lines) => {
                const { editor } = openTable(lines.join('\n'));
                const extended = openTable(editor.insertRow(2)!.join('\n')).editor;

                expect(extended.table.body).toHaveLength(editor.table.body.length + 1);
                expect(getPandocTableCells(extended.table).slice(0, 6).map(({ source }) => source))
                    .toEqual(editor.cells.map(({ source }) => source));
            }
        );

        it('does not split a cell which spans rows', () => {
            expect(openTable(GRID.join('\n')).editor.insertRow(1)).toBeNull();
        });
    });

    describe('finding a cell', () => {
        const table = [...GRID, '', ': Caption'].join('\n');

        it.each<[string, { line: number; column: number }, TableCellIndex, number]>([
            ['text', { line: 5, column: 9 }, 4, 1],
            ['padding', { line: 5, column: 11 }, 4, 1],
            ['a border', { line: 0, column: 8 }, 1, 0],
            ['a cell which spans rows', { line: 4, column: 2 }, 2, 1],
            ['a caption', { line: 8, column: 4 }, 'caption', 2]
        ])('finds the cell at %s', (_name, position, index, offset) => {
            expect(locateCell(openTable(table).editor, position)).toEqual({ index, offset });
        });
    });
});
