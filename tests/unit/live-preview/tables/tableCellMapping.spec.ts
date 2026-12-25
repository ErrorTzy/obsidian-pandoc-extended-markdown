import { EditorSelection, EditorState } from '@codemirror/state';

import type { RenderedTable } from '../../../../src/live-preview/tables/tableModel';

import {
    getCellOffset,
    getMainSelection,
    locateSelection
} from '../../../../src/live-preview/tables/tableCellMapping';
import { ALL_TABLE_OPTIONS, openTable } from '../../../fixtures/pandocTables';

const DOCUMENT = [
    'Text',
    '',
    '> +-----+-----+',
    '> | a   | b   |',
    '> +=====+=====+',
    '> | one | two |',
    '> +-----+-----+'
].join('\n');

function select(anchor: number, head = anchor, doc = DOCUMENT) {
    const { located, editor, map } = openTable(doc);
    const table = {
        located,
        startLine: located.startLine + 1,
        context: { options: ALL_TABLE_OPTIONS }
    } as unknown as RenderedTable;
    const state = EditorState.create({ doc, selection: { anchor, head } });
    return { state, table, editor, map };
}

describe('Table cell mapping', () => {
    const start = DOCUMENT.indexOf('two');

    it('finds the start of a cell in the document', () => {
        const { state, table } = select(0);

        expect(getCellOffset(state, table, 3)).toBe(start);
    });

    it.each([
        ['a pipe table', 'Text\n\n| a | b |\n|---|---|\n| 1 | 2 |'],
        ['a simple table', 'Text\n\na   b\n--- ---\n1   2'],
        ['a table in a quote', '> | a | b |\n> |---|---|\n> | 1 | 2 |'],
        ['a table in an item with tabs', '-\titem\n\n\t| a | b |\n\t|---|---|\n\t| 1 | 2 |']
    ])('finds the start of a cell in %s', (_name, doc) => {
        const { state, table } = select(0, 0, doc);

        expect(getCellOffset(state, table, 3)).toBe(doc.indexOf('2'));
    });

    it('finds the cell which contains a selection', () => {
        const { state, table, editor } = select(start + 1, start + 3);

        expect(locateSelection(state, table, editor)).toMatchObject({
            index: 3,
            selection: { main: { from: 1, to: 3 } }
        });
    });

    it('finds no cell for a selection across cells', () => {
        const { state, table, editor } = select(DOCUMENT.indexOf('one'), start + 1);

        expect(locateSelection(state, table, editor)).toBeNull();
    });

    it('places the main selection where the text of the cell is', () => {
        const { editor, map } = select(0);
        const edit = map.createEdit([...editor.lines]);

        expect(getMainSelection(EditorSelection.single(1, 3), edit, editor.read(3)))
            .toMatchObject({ main: { from: start + 1, to: start + 3 } });
    });
});
