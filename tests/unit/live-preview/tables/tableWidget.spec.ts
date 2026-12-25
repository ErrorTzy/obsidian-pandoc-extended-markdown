import { EditorState, Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { TableRenderContextFactory } from '../../../../src/live-preview/tables/tableRenderContext';
import { PandocTableWidget } from '../../../../src/live-preview/tables/tableWidget';
import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createBlockOptions } from '../../../../src/shared/blocks/blockOptions';

/** Create the widget of the first table in a note. */
function createWidget(before: string, table: string): PandocTableWidget {
    const lines = `${before}\n\n${table}`.split('\n');
    const options = createBlockOptions(DEFAULT_SETTINGS);
    const document = parseTableDocument(lines, options);
    const [located] = document.tables;
    const { startLine, endLine } = located;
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
    const EDITOR = new EditorView({ state: EditorState.create() });
    const EXAMPLE = createGridTable('(@) x');
    const THEOREM = createGridTable('::: {.theorem title="T &"}', 'x', ':::');

    // The editor only updates the element of a widget which is not equal to the earlier one.
    it.each([
        ['an example', EXAMPLE, 'Text', '(@) new'],
        ['the title of a div', THEOREM, 'Text', '::: {.theorem title="T &"}\nx\n:::'],
        ['a reference', createGridTable('see (@a)'), '(@a) x', '(@) new\n(@a) x'],
        ['a footnote', createGridTable('x[^a]'), '[^a]: x', '[^a]: x\n\ny[^a]'],
        ['a link', createGridTable('[a]'), '[a]: b', '[a]: c'],
        ['the div around it', EXAMPLE, '::: note', '::: warning']
    ])('changes with %s, which depends on the text before the table', (_name, table, before, after) => {
        expect(createWidget(before, table).eq(createWidget(before, table))).toBe(true);
        expect(createWidget(after, table).eq(createWidget(before, table))).toBe(false);
    });

    it('stays the same after a change which does not matter for it', () => {
        expect(createWidget('Text', THEOREM).eq(createWidget('Other text\n\n- item', THEOREM))).toBe(true);
    });

    it.each([
        ['- ', '  ', '•'],
        ['1.  ', '    ', '1.'],
        ['> - ', '>   ', '•'],
        ['-\t', '\t', '•'],
        ['1.  x\n\n    ', '    ', undefined],
        ['1.  x\n\n\t', '\t', undefined],
        ['1.  x\n\n    > ', '    > ', undefined]
    ])('keeps the marker of an item only if the table starts it: %j', (first, others, marker) => {
        const element = createWidget('Text', `${first}a | b\n${others}--- | ---\n${others}c | d`).toDOM(EDITOR);
        expect(element.querySelector('table')).not.toBeNull();
        expect(element.querySelector('.pem-table-list-marker')?.textContent).toBe(marker);
    });

    it('continues the frame of the innermost div which is still open', () => {
        const before = '::: outer\n::: {.theorem .note}\n::: closed\nText\n:::';
        const { classList } = createWidget(before, EXAMPLE).toDOM(EDITOR);

        expect(Array.from(classList).filter(name => name.startsWith('cm-pem-fenced-div'))).toEqual([
            'cm-pem-fenced-div-line',
            'cm-pem-fenced-div-content',
            'cm-pem-fenced-div-inner',
            'cm-pem-fenced-div-depth-2',
            'cm-pem-fenced-div-theorem',
            'cm-pem-fenced-div-note'
        ]);
    });
});
