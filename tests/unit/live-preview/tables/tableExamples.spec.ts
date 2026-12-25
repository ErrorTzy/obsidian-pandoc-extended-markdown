import { Text } from '@codemirror/state';
import { App, MarkdownPostProcessorContext, MarkdownRenderer } from 'obsidian';

import { pluginStateManager } from '../../../../src/core/state/pluginStateManager';
import { TableRenderContextFactory } from '../../../../src/live-preview/tables/tableRenderContext';
import { PandocTableView } from '../../../../src/live-preview/tables/tableView';
import { processReadingMode } from '../../../../src/reading-mode/processor';
import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createBlockOptions } from '../../../../src/shared/blocks/blockOptions';

const PATH = 'note.md';
const render = MarkdownRenderer.render as jest.Mock;

describe('examples in tables of the editor', () => {
    const renderText = render.getMockImplementation() as typeof MarkdownRenderer.render;
    const config = createProcessorConfig(DEFAULT_SETTINGS);
    let view: PandocTableView | null = null;

    /** Show the first table of a text in the editor, whose cells go through this plugin again. */
    const showTable = async (text: string): Promise<string[]> => {
        const lines = text.split('\n');
        const options = createBlockOptions(DEFAULT_SETTINGS);
        const document = parseTableDocument(lines, options);
        const [located] = document.tables;
        const { startLine, endLine } = located.table;
        const sourceLines = lines.slice(startLine, endLine + 1);
        const factory = new TableRenderContextFactory(
            Text.of(lines), lines, document, options, DEFAULT_SETTINGS, new App(), PATH);
        const content = {
            located, sourceLines, context: factory.create(located, sourceLines.join('\n'))
        };
        if (!view?.update(content)) {
            view = new PandocTableView(content, {
                editCell: jest.fn(), openCellMenu: jest.fn(), editSource: null, requestMeasure: jest.fn()
            });
        }
        await new Promise(resolve => window.setTimeout(resolve));
        return Array.from(view.element.querySelectorAll('td'), cell => {
            cell.querySelectorAll<HTMLElement>('li[data-example-number]').forEach(item => {
                item.dataset.text = `{${item.dataset.exampleNumber}} ${item.textContent}`;
            });
            const items = Array.from(cell.querySelectorAll<HTMLElement>('[data-text]'));
            return items.map(({ dataset }) => dataset.text).join(', ') || (cell.textContent ?? '');
        });
    };

    beforeEach(() => {
        view = null;
        pluginStateManager.clearAllStates();
        // Obsidian creates and processes all elements before it returns.
        render.mockImplementation((app, markdown, element, sourcePath, component) => {
            const rendered = renderText(app, markdown, element, sourcePath, component);
            element.innerHTML = element.innerHTML.replace(/&lt;span&gt;&lt;\/span&gt;/g, '<span></span>');
            void processReadingMode(element, {
                sourcePath, docId: '', getSectionInfo: () => null, addChild: jest.fn(), frontmatter: null
            } as MarkdownPostProcessorContext, config, app);
            return rendered;
        });
    });

    afterEach(() => {
        render.mockImplementation(renderText);
        pluginStateManager.clearAllStates();
    });

    const expectNoExamples = (): void => {
        const { exampleCounter, exampleMap, exampleContent } = pluginStateManager.getDocumentState(PATH);
        expect(exampleCounter).toBe(0);
        expect(exampleMap.size).toBe(0);
        expect(exampleContent.size).toBe(0);
    };

    it('neither counts nor registers the text of pipe table cells', async () => {
        const table = '| h | i |\n|---|---|\n| (@a) y *k* | (@b) z *k* |\n\nTable: Cap';
        expect(await showTable(`(@b) x\n\n${table}\n\n(@c) y`)).toEqual(['(@a) y k', '(1) z k']);
        expectNoExamples();
    });

    it('takes the marker of a list in a pipe table cell for text', async () => {
        const table = '| #. x *k* | (a) y *k* |\n|---|---|\n| a. z *k* | (1) w *k* |\n\nTable: Cap';
        expect(await showTable(table)).toEqual(['a. z k', '(1) w k']);
    });

    it('numbers the examples in grid table cells along with the others', async () => {
        const table = [
            '+-----------+-------------+',
            '| (@a) *y*  | (@) *z*     |',
            '|           |             |',
            '| (@d) w    |             |',
            '+-----------+-------------+'
        ].join('\n');
        expect(await showTable(`(@b) x\n\n${table}\n\n(@c) y`))
            .toEqual(['{2} y, {3} w', '{4} z']);
        // The number of a cell can change without its text.
        expect(await showTable(`(@b) x\n(@) new\n\n${table}\n\n(@c) y`))
            .toEqual(['{3} y, {4} w', '{5} z']);
        expectNoExamples();
    });

    it('numbers examples without parentheses', async () => {
        const table = [
            '+---------+----------+',
            '| @a. *y* | @b) *z*  |',
            '|         |          |',
            '|         | text     |',
            '+---------+----------+'
        ].join('\n');
        expect(await showTable(table)).toEqual(['{1} y', '{2} z']);
        expect(await showTable(`@c. x\n\n${table}`)).toEqual(['{2} y', '{3} z']);
    });
});
