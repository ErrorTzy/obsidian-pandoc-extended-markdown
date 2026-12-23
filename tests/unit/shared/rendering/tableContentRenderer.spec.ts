import { App, Component, MarkdownRenderer } from 'obsidian';

import type { TableRenderContext } from '../../../../src/shared/rendering/tableContentRenderer';

import { TableContentRenderer } from '../../../../src/shared/rendering/tableContentRenderer';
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

    it('shows the source when rendering fails', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        render.mockRejectedValueOnce(new Error('failed'));
        const { cell } = await renderCell('*x*');

        expect(cell.textContent).toBe('*x*');
        consoleError.mockRestore();
    });
});
