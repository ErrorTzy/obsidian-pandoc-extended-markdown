import { Text } from '@codemirror/state';

import { TableRenderContextFactory } from '../../../../src/live-preview/tables/tableRenderContext';
import { PandocTableWidget } from '../../../../src/live-preview/tables/tableWidget';
import { parseTableDocument } from '../../../../src/shared/tables/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../../src/shared/utils/tableOptions';

/** Create the widget of the first table in a note. */
function createWidget(before: string, table: string): PandocTableWidget {
    const lines = `${before}\n\n${table}`.split('\n');
    const options = createTableOptions(DEFAULT_SETTINGS);
    const document = parseTableDocument(lines, options);
    const [located] = document.tables;
    const { startLine, endLine } = located.table;
    const sourceLines = lines.slice(startLine, endLine + 1);
    const factory = new TableRenderContextFactory(
        Text.of(lines), lines, document, options, DEFAULT_SETTINGS, undefined, 'note.md');
    const context = factory.create(located, sourceLines.join('\n'));
    return new PandocTableWidget({ located, sourceLines, context, startLine: startLine + 1 });
}

const createGridTable = (...lines: string[]): string =>
    ['+-----------------------------+', ...lines.map(line => `| ${line.padEnd(27)} |`), '+-----------------------------+']
        .join('\n');

describe('PandocTableWidget', () => {
    const EXAMPLE = createGridTable('(@) x');
    const THEOREM = createGridTable('::: {.theorem title="T &"}', 'x', ':::');

    // The editor only updates the element of a widget which is not equal to the earlier one.
    it.each([
        ['an example', EXAMPLE, 'Text', '(@) new'],
        ['the title of a div', THEOREM, 'Text', '::: {.theorem title="T &"}\nx\n:::'],
        ['a reference', createGridTable('see (@a)'), '(@a) x', '(@) new\n(@a) x'],
        ['a footnote', createGridTable('x[^a]'), '[^a]: x', '[^a]: x\n\ny[^a]'],
        ['a link', createGridTable('[a]'), '[a]: b', '[a]: c']
    ])('changes with %s, which depends on the text before the table', (_name, table, before, after) => {
        expect(createWidget(before, table).eq(createWidget(before, table))).toBe(true);
        expect(createWidget(after, table).eq(createWidget(before, table))).toBe(false);
    });

    it('stays the same after a change which does not matter for it', () => {
        expect(createWidget('Text', THEOREM).eq(createWidget('Other text\n\n- item', THEOREM))).toBe(true);
    });
});
