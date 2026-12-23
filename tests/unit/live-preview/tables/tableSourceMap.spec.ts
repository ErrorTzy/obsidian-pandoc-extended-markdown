import { openTable, replaceTableLines } from '../../../fixtures/pandocTables';

const TABLE = '| a | b |\n|---|---|\n| 1 | 2 |';

function edit(markdown: string, cell: number, text: string): string {
    const { editor, map } = openTable(markdown);
    return replaceTableLines(markdown, map, editor.write(cell, text) ?? []);
}

describe('TableSourceMap', () => {
    it('changes no more text than necessary', () => {
        const { editor, map } = openTable(`Text\n\n${TABLE}`);

        expect(map.createEdit(editor.write(3, '20')!).changes)
            .toEqual({ from: 33, to: 33, insert: '0' });
        expect(map.createEdit([...editor.lines]).changes).toBeNull();
    });

    it.each([
        ['a quote', `> ${TABLE.replace(/\n/g, '\n> ')}`, '> | 1 | new |'],
        ['a list item', `- item\n\n  ${TABLE.replace(/\n/g, '\n  ')}`, '  | 1 | new |'],
        ['a tab-indented list item', `1.\titem\n\n\t${TABLE.replace(/\n/g, '\n\t')}`,
            '    | 1 | new |']
    ])('keeps the markup of %s', (_name, markdown, line) => {
        const lines = markdown.split('\n');

        expect(edit(markdown, 3, 'new').split('\n')).toEqual([...lines.slice(0, -1), line]);
    });

    it('continues the markup of a container on added lines', () => {
        const table = '- +-----+\n  | a   |\n  +-----+'.replace(/^/gm, '> ');

        expect(edit(table, 0, '- x\n- y').split('\n'))
            .toEqual(['> - +-----+', '>   | - x |', '>   | - y |', '>   +-----+']);
    });

    it('maps positions between the table and the document', () => {
        const markdown = `1.\titem\n\n\t${TABLE.replace(/\n/g, '\n\t')}`;
        const { map } = openTable(markdown);
        const offset = markdown.indexOf('2');

        expect(map.find(offset)).toEqual({ line: 2, column: 6 });
        expect(map.locate({ line: 2, column: 6 })).toBe(offset);
        expect(map.find(0)).toEqual({ line: 0, column: 0 });
    });
});
