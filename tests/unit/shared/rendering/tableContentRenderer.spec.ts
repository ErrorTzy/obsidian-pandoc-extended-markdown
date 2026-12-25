import { App, Component, MarkdownRenderer } from 'obsidian';

import type { TableRenderContext } from '../../../../src/shared/rendering/tableContentRenderer';

import { TableContentRenderer } from '../../../../src/shared/rendering/tableContentRenderer';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';
import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { DocumentDivs } from '../../../../src/shared/document/documentDivs';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';

const render = MarkdownRenderer.render as jest.Mock;

function createContext(overrides: Partial<TableRenderContext> = {}): TableRenderContext {
    return {
        app: new App(),
        sourcePath: 'note.md',
        options: ALL_TABLE_OPTIONS,
        linkDefinitions: [],
        noteLabels: new Set(),
        precedingNotes: 0,
        transformText: text => text,
        ...overrides
    };
}

async function renderCell(
    source: string,
    { blocks = false, ...context }: Partial<TableRenderContext> & { blocks?: boolean } = {}
): Promise<{ cell: HTMLElement; onRendered: jest.Mock }> {
    const cell = document.createElement('td');
    const onRendered = jest.fn();
    new TableContentRenderer(createContext(context), new Component(), onRendered)
        .render(cell, { source, blocks });
    await new Promise(resolve => setTimeout(resolve));
    return { cell, onRendered };
}

describe('TableContentRenderer', () => {
    const renderText = render.getMockImplementation();

    beforeEach(() => {
        render.mockClear();
        render.mockImplementation(renderText);
    });

    it('shows plain text without the Markdown renderer', async () => {
        const { cell } = await renderCell('Example of a row that\nspans lines, 12.0%');

        expect(cell.textContent).toBe('Example of a row that spans lines, 12.0%');
        expect(render).not.toHaveBeenCalled();
    });

    it.each([
        [false, '[a **b**]{.underline} `[c]{.ul}`'],
        [true, '- [a **b**]{.underline} `[c]{.ul}`']
    ])('writes styled text as HTML where it is enabled (blocks: %s)', async (blocks, source) => {
        await renderCell(source, { blocks });
        expect(render.mock.calls[0][1]).toContain('[a **b**]{.underline} `[c]{.ul}`');

        await renderCell(source, { blocks, textStyles: ['underline'] });
        expect(render.mock.calls[1][1])
            .toContain('<u class="pem-underline">a **b**</u> `[c]{.ul}`');
    });

    it('does not let Obsidian take a rule at the start for properties', async () => {
        await renderCell('---\n\na: b\n\n---\n\nc', { blocks: true });

        expect(render.mock.calls[0][1]).toBe('***\n\na: b\n\n---\n\nc');
    });

    it.each([
        [false, 'a \\-- *b* -- c', '<p>a -- <em>b</em> -- c</p>', 'a ‹-›- b -- c'],
        [true, 'a \\-- b\n\n- \\^c^', '<p>a -- b</p><ul><li>^c^</li></ul>', 'a ‹-›- b‹^›c^']
    ])('marks characters after a backslash, before it is processed (blocks: %s)', async (blocks, source, html, text) => {
        render.mockImplementation(async (_app, _markdown: string, element: HTMLElement) => {
            element.innerHTML = html;
        });
        const cell = document.createElement('td');
        const shown: string[] = [];
        new TableContentRenderer(createContext(), new Component(), jest.fn(), () => true, {
            finishContent: element => {
                shown.push(element.innerHTML.replace(/<span class="pem-escaped-text">(.)<\/span>/g, '‹$1›')
                    .replace(/<[^>]*>/g, ''));
            }
        }).render(cell, { source, blocks });
        await new Promise(resolve => setTimeout(resolve));

        expect(shown).toEqual([text]);
    });

    it.each(['- item', '# heading', '1. one', '> quote', 'A. fancy'])(
        'keeps %s literal in an inline cell',
        async source => {
            render.mockImplementation(async (_app, markdown: string, element: HTMLElement) => {
                // Only text at the start of the Markdown could begin another block.
                expect(markdown.startsWith(source)).toBe(false);
                element.innerHTML = `<p>${markdown}</p>`;
            });
            const { cell } = await renderCell(source);

            expect(cell.innerHTML).toBe(source.replace('>', '&gt;'));
        }
    );

    it('passes link definitions to the renderer', async () => {
        const { onRendered } = await renderCell('[text][ref]', {
            linkDefinitions: ['[ref]: https://example.com']
        });

        expect(render.mock.calls[0][1]).toContain('[ref]: https://example.com');
        expect(onRendered).toHaveBeenCalledTimes(1);
    });

    it('numbers footnotes after those before the table', async () => {
        await renderCell('x[^a] y[^a]', { noteLabels: new Set(['a']), precedingNotes: 2 });

        expect(render.mock.calls[0][1]).toMatch(/>3<\/sup> y<sup.*>4<\/sup>/);
    });

    it('renders tables nested in a grid cell', async () => {
        render.mockImplementationOnce(async (_app, markdown: string, element: HTMLElement) => {
            element.innerHTML = markdown;
        });
        const { cell } = await renderCell('+---+\n| x |\n+---+', { blocks: true });

        expect(cell.querySelector('table td')?.textContent).toBe('x');
    });

    describe('blocks which only Pandoc knows', () => {
        const options = createTableOptions(normalizeSettings({}));

        beforeEach(() => {
            render.mockImplementation(async (_app, markdown: string, element: HTMLElement) => {
                element.innerHTML = markdown.split('\n\n').map(block =>
                    /^\s*<div/.test(block) ? block : `<p>${block.trim()}</p>`).join('');
            });
        });

        it('renders fenced divs, whose titles have the numbers of the document', async () => {
            const cellLines = ['a', '', '::: {.theorem title="T &"}', '*b*', '', ':::'];
            const lines = ['::: {.theorem title="T &"}', 'x', ':::', '',
                '+----------------------------+',
                ...cellLines.map(line => `| ${line.padEnd(26)} |`),
                '+----------------------------+'];
            const divs = DocumentDivs.read(lines, normalizeSettings({})).getInTable(4);
            const { cell } = await renderCell(cellLines.join('\n'), { blocks: true, options, divs });

            expect(cell.querySelector(':scope > p')?.textContent).toBe('a');
            expect(cell.querySelector('.theorem > .pem-fenced-div-title')?.textContent).toBe('T 2');
            // The only paragraph of a cell is just text, but not that of a div.
            expect(cell.querySelector('.theorem > .pem-fenced-div-content > p')?.textContent)
                .toContain('*b*');
        });

        it('renders definition lists like Pandoc, whether they are loose or not', async () => {
            const { cell } = await renderCell(
                'T\n:   one\n:   *two*\n\nU\n\n:   three', { blocks: true, options });

            expect(Array.from(cell.querySelectorAll('dl > *'), ({ tagName, firstElementChild }) =>
                [tagName, firstElementChild?.tagName])).toEqual([
                ['DT', undefined], ['DD', undefined], ['DD', undefined],
                ['DT', undefined], ['DD', 'P']
            ]);
        });
    });

    it('shows the source when rendering fails', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        render.mockRejectedValueOnce(new Error('failed'));
        const { cell } = await renderCell('*x*');

        expect(cell.textContent).toBe('*x*');
        consoleError.mockRestore();
    });

    describe('renderTable', () => {
        const createTable = (cells: string[]) => {
            const lines = ['| A |', '|---|', ...cells.map(cell => `| ${cell} |`)];
            return parseTableDocument(lines, ALL_TABLE_OPTIONS).tables[0].table;
        };

        const renderCells = async (cells: string[]) => {
            const finished: string[] = [];
            const renderer = new TableContentRenderer(
                createContext(), new Component(), jest.fn(), () => true,
                { finishContent: (_element, source) => finished.push(source) }
            );
            const table = renderer.renderTable(createTable(cells));
            await renderer.whenRendered();
            return {
                finished,
                contents: Array.from(table.querySelectorAll('td'), cell => cell.innerHTML)
            };
        };

        beforeEach(() => {
            render.mockImplementation(async (_app, markdown: string, element: HTMLElement) => {
                element.innerHTML = markdown.split('\n\n').map(block =>
                    `<p>${block.replace(/\*(.+?)\*/g, '<em>$1</em>')}</p>`).join('\n');
            });
        });

        it('renders formatted cells together', async () => {
            const { contents, finished } = await renderCells(
                Array.from({ length: 1000 }, (_, index) => `*${index}*`));

            expect(contents).toEqual(Array.from({ length: 1000 }, (_, index) => `<em>${index}</em>`));
            expect(finished).toHaveLength(1000);
            expect(render.mock.calls.length).toBeLessThanOrEqual(10);
        });

        it('only moves the nodes which it shows', async () => {
            const removals: Node[] = [];
            const observer = new MutationObserver(records => records.forEach(record =>
                removals.push(...Array.from(record.removedNodes))));
            render.mockImplementation(async (_app, _markdown: string, element: HTMLElement) => {
                element.innerHTML = '<p><span></span> <em>a</em></p>';
                observer.observe(element, { childList: true, subtree: true });
            });
            const { contents } = await renderCells(['*a*']);
            observer.disconnect();

            expect(contents).toEqual(['<em>a</em>']);
            expect(removals.map(node => node.nodeName)).toEqual(['EM']);
        });

        it('renders content on its own which could change the next cell', async () => {
            const cells = ['*a*', '<b>*b*', '%% *c*', '*d*<br>*e*', '$$*f*', '![[*g*]]', '*h*'];
            const { finished } = await renderCells(cells);

            // Obsidian numbers and links the content of cells in the order of the document.
            expect(finished).toEqual(cells);
            expect(render.mock.calls.map(call => (call[1] as string).split('\n\n').length))
                .toEqual([1, 1, 1, 1, 1, 1, 1]);
        });

        it('renders cells one by one when they cannot be told apart', async () => {
            render.mockImplementation(async (_app, markdown: string, element: HTMLElement) => {
                element.innerHTML = `<p>${markdown}</p>`;
            });
            const { contents } = await renderCells(['*a*', '*b*', '*c*']);

            expect(contents).toEqual(['*a*', '*b*', '*c*']);
        });

        it('shows the source of every cell when rendering fails', async () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
            render.mockRejectedValue(new Error('failed'));
            const { contents } = await renderCells(['*a*', '*b*']);

            expect(contents).toEqual(['*a*', '*b*']);
            consoleError.mockRestore();
        });
    });
});
