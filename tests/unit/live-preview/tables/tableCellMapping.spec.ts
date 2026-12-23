import type { EditorState } from '@codemirror/state';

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

function select(anchor: number, head = anchor) {
    const { located, editor, map } = openTable(DOCUMENT);
    const lines = DOCUMENT.split('\n');
    const table = {
        located,
        startLine: located.table.startLine + 1,
        context: { options: ALL_TABLE_OPTIONS }
    } as unknown as RenderedTable;
    const doc = {
        length: DOCUMENT.length,
        lines: lines.length,
        line: (number: number) => {
            const from = lines.slice(0, number - 1).join('\n').length + (number > 1 ? 1 : 0);
            const text = lines[number - 1];
            return { from, to: from + text.length, text, number };
        },
        lineAt: (offset: number) =>
            doc.line(DOCUMENT.slice(0, offset).split('\n').length)
    };
    const main = { anchor, head, empty: anchor === head };
    const state = { doc, selection: { main } } as unknown as EditorState;
    return { state, table, editor, map };
}

describe('Table cell mapping', () => {
    const start = DOCUMENT.indexOf('two');

    it('finds the start of a cell in the document', () => {
        const { state, table } = select(0);

        expect(getCellOffset(state, table, 3)).toBe(start);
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
        const selection = { ranges: [{ anchor: 1, head: 3 }], mainIndex: 0 };

        expect(getMainSelection(selection as never, edit, editor.read(3)))
            .toMatchObject({ main: { from: start + 1, to: start + 3 } });
    });
});
