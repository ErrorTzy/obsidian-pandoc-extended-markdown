import { App, MarkdownPostProcessorContext, MarkdownRenderer } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { ProcessorConfig } from '../../../src/shared/types/processorConfig';
import { FakePreview, SectionInput, createApp, parseHtml } from './tables/fakePreview';

const renderMock = MarkdownRenderer.render as jest.Mock;

/** Wait for the frames after which reading mode takes the final content into account. */
const waitForReconciliation = (): Promise<void> =>
    new Promise(resolve => window.setTimeout(resolve, 150));

const createDefinition = (index: number): string => `Term ${index}\n:   Text ${index}`;

function createNote(count: number, separator = '\n\n'): { text: string; sections: SectionInput[] } {
    const text = Array.from({ length: count }, (_, index) => createDefinition(index)).join(separator);
    const linesPerSection = separator.split('\n').length;
    return {
        text,
        sections: Array.from({ length: count }, (_, index) => [
            `<p>Term ${index}<br>:   Text ${index}</p>`,
            index * linesPerSection,
            index * linesPerSection + 1
        ])
    };
}

const render = renderMock.getMockImplementation() as typeof MarkdownRenderer.render;

/** Let Obsidian render list items with a text as some HTML. */
function renderItemsWith(text: string, html: string): void {
    renderMock.mockImplementation(async (...args: Parameters<typeof render>) => {
        await render(...args);
        const [, markdown, element] = args;
        if (markdown.includes(text)) {
            element.innerHTML = `<ul><li>${html}</li></ul>`;
        }
    });
}

const getLists = (container: HTMLElement, selector = 'dl'): string[][] =>
    Array.from(container.querySelectorAll(selector)).map(list =>
        Array.from(list.children).map(child => child.textContent ?? ''));

function makeReadable(app: App, getText: () => string): App {
    Object.assign(app.workspace, { getActiveFile: () => ({ path: 'note.md' }) });
    Object.assign(app.vault, { cachedRead: () => Promise.resolve(getText()) });
    return app;
}

describe('rendering of definition lists', () => {
    beforeEach(() => {
        renderMock.mockClear();
        renderMock.mockImplementation(render);
    });

    afterEach(() => {
        pluginStateManager.clearAllStates();
    });

    it('stops once a note with nothing else shows its lists', async () => {
        const { text, sections } = createNote(3);
        const preview = new FakePreview();
        makeReadable(preview.app, () => text);
        document.body.append(preview.container);
        preview.render(text, sections);
        await waitForReconciliation();
        const renders = renderMock.mock.calls.length;
        const lists = getLists(preview.container);

        await waitForReconciliation();

        expect(lists).toEqual([['Term 0', 'Text 0', 'Term 1', 'Text 1', 'Term 2', 'Text 2']]);
        expect(renderMock.mock.calls.length).toBe(renders);
        // A term and a description for each of the three definitions.
        expect(renders).toBe(6);
        preview.unload();
        preview.container.remove();
    });

    it('shows the items of a list of which only a part is in the document', async () => {
        const { text, sections } = createNote(4);
        const preview = new FakePreview();
        makeReadable(preview.app, () => text);
        document.body.append(preview.container);
        preview.render(text, sections);
        const elements = Array.from(preview.container.children);
        // Obsidian removes sections which are far from the visible part of a note.
        elements[0].remove();
        elements[3].remove();
        await waitForReconciliation();

        expect(getLists(preview.container)).toEqual([['Term 1', 'Text 1'], ['Term 2', 'Text 2']]);
        // Only the content of the two items was rendered.
        expect(renderMock.mock.calls.length).toBe(4);

        preview.container.replaceChildren(...elements);
        await waitForReconciliation();
        expect(getLists(preview.container)).toEqual([
            ['Term 0', 'Text 0', 'Term 1', 'Text 1', 'Term 2', 'Text 2', 'Term 3', 'Text 3']
        ]);

        // The list has the text of the other sections, which Obsidian adds when it scrolls.
        preview.container.replaceChildren(...elements.slice(1));
        await waitForReconciliation();
        expect(preview.container.textContent).toBe('');
        preview.container.replaceChildren(...elements);
        await waitForReconciliation();
        expect(getLists(preview.container)).toHaveLength(1);
        preview.unload();
        preview.container.remove();
    });

    it('shows a list again after one of its definitions changed', async () => {
        const { text, sections } = createNote(3);
        const preview = new FakePreview();
        let current = text;
        makeReadable(preview.app, () => current);
        document.body.append(preview.container);
        preview.render(text, sections);
        await waitForReconciliation();

        current = text.replace('Text 1', 'Changed');
        preview.render(current, sections.map(([html, ...lines]) =>
            [html.replace('Text 1', 'Changed'), ...lines]));
        await waitForReconciliation();

        expect(getLists(preview.container)).toEqual([
            ['Term 0', 'Text 0', 'Term 1', 'Changed', 'Term 2', 'Text 2']
        ]);
        preview.unload();
        preview.container.remove();
    });

    describe.each([['open', false], ['embedded', true]])('in an %s note', (_name, isEmbedded) => {
        let preview: FakePreview;
        let text: string;

        const show = async (sections: SectionInput[]): Promise<void> => {
            preview.outdatedSections.clear();
            preview.render(text, sections);
            await waitForReconciliation();
        };

        beforeEach(() => {
            preview = new FakePreview(true, isEmbedded);
            makeReadable(preview.app, () => text);
            document.body.append(preview.container.parentElement as HTMLElement);
        });

        afterEach(() => {
            preview.unload();
            preview.container.parentElement?.remove();
        });

        it('keeps the sections of a list, which have no height without content', async () => {
            const note = createNote(3);
            text = note.text;
            await show(note.sections);

            const sections = Array.from(preview.container.children);
            expect(sections.map(section => section.childNodes.length)).toEqual([1, 0, 0]);
            expect(getLists(sections[0] as HTMLElement)).toHaveLength(1);
            // Otherwise Obsidian leaves room for them, or shows too little after them.
            expect(Array.from(preview.outdatedSections)).toEqual(sections);
            const requests = preview.renderRequests;
            expect(requests).toBeGreaterThan(0);
            await waitForReconciliation();
            expect(preview.renderRequests).toBe(requests);
        });

        it('leaves no room after a list which is the end of the note', async () => {
            const note = createNote(3);
            const getLastLists = (): string[][] =>
                getLists(preview.container, 'dl.pem-definition-list-last');
            text = note.text;
            await show(note.sections);
            expect(getLastLists()).toEqual(getLists(preview.container));
            const measured = preview.renderRequests;
            await waitForReconciliation();
            expect(preview.renderRequests).toBe(measured);

            text = `${note.text}\n\nafter`;
            await show([...note.sections, ['<p>after</p>', 9]]);
            expect(getLists(preview.container)).toHaveLength(1);
            expect(getLastLists()).toEqual([]);
        });

        it('shows a list whose text is not the one of its source, in a note with nothing else', async () => {
            text = createNote(2).text;
            await show([
                ['<p>Rendered by<br>another plugin</p>', 0, 1],
                ['<p>Rendered<br>in another way</p>', 3, 4]
            ]);

            expect(getLists(preview.container)).toEqual([['Term 0', 'Text 0', 'Term 1', 'Text 1']]);
            expect(preview.container.textContent).not.toContain('another');
            const renders = renderMock.mock.calls.length;
            await waitForReconciliation();
            expect(renderMock.mock.calls.length).toBe(renders);
        });

        it('shows a nested block of a list whose text is not the one of its source', async () => {
            renderItemsWith('nested', '<p>Text</p><ul><li>nested</li></ul>');
            text = 'Term\n:   Text\n\n    - nested\n\nOther\n:   Last';
            await show([
                ['<p>Rendered<br>in another way</p>', 0, 1],
                ['<pre><code>- nested</code></pre>', 3, 3],
                ['<p>Also<br>in another way</p>', 5, 6]
            ]);

            const [list, ...others] = Array.from(preview.container.querySelectorAll('dl'));
            expect(others).toEqual([]);
            expect(Array.from(list.children).map(child => child.textContent))
                .toEqual(['Term', 'Textnested', 'Other', 'Last']);
            expect(preview.container.querySelector('pre')).toBeNull();
        });

        it.each([
            ['math', '$x$', '<span class="math math-inline"><mjx-container></mjx-container></span>'],
            ['code', '`x`', '<code>x</code>'],
            ['an image', '![x](y)', '<img alt="x" src="y">']
        ])('keeps a definition which is only %s', async (_content, source, html) => {
            renderItemsWith(source, html);
            const definition: SectionInput[0] = `<p>Term<br>: ${html}</p>`;

            text = `Term\n: ${source}`;
            await show([[definition, 0, 1]]);
            const alone = preview.container.querySelector('dd')?.innerHTML;
            text = `before\n\nTerm\n: ${source}`;
            await show([['<p>before</p>', 0], [definition, 2, 3]]);
            const afterText = preview.container.querySelector('dd')?.innerHTML;

            expect([alone, afterText]).toEqual([html, html]);
        });

        it('does not render a single item again whose text is not the one of its source', async () => {
            text = createNote(1).text;
            await show([['<p>Rendered by<br>another plugin</p>', 0, 1]]);
            const renders = renderMock.mock.calls.length;
            preview.container.append(document.createElement('div'));
            await waitForReconciliation();

            expect(getLists(preview.container)).toEqual([['Term 0', 'Text 0']]);
            expect(renderMock.mock.calls.length).toBe(renders);
        });

        it('does not show the source of a list again which was moved into a fenced div', async () => {
            const note = createNote(2);
            text = `::: note\n\n${note.text}\n\n:::\n\nafter`;
            await show([
                ['<p>::: note</p>', 0], ['<p>Term 0<br>:   Text 0</p>', 2, 3],
                ['<p>Term 1<br>:   Text 1</p>', 5, 6], ['<p>:::</p>', 8], ['<p>after</p>', 10]
            ]);
            await waitForReconciliation();

            const lists = [['Term 0', 'Text 0', 'Term 1', 'Text 1']];
            const content = preview.container.querySelector('.pem-fenced-div-content');
            expect(getLists(content as HTMLElement)).toEqual(lists);
            expect(getLists(preview.container)).toEqual(lists);
            expect(preview.container.textContent).not.toContain(':   Text');
            const { childNodes } = preview.container.lastElementChild as HTMLElement;
            expect(Array.from(childNodes, node => node.textContent)).toEqual(['after']);
        });

        it.each([
            ['Term\n\n:   Text\n\nTerm 2\n:   Text 2',
                '<p>Term</p><p>:   Text</p><p>Term 2<br>:   Text 2</p>'],
            ['Term\n:   Text\n\nTerm 2\n\n:   Text 2',
                '<p>Term<br>:   Text</p><p>Term 2</p><p>:   Text 2</p>']
        ])('keeps the other content of a fenced div which has the source of a list: %j', async (source, html) => {
            text = `::: note\nintro\n\n${source}\n\noutro\n\n:::\n\nafter`;
            const content = `<p>intro</p>${html}<p>outro</p>`;
            await show([
                [`<div class="pem-fenced-div"><div class="pem-fenced-div-content">${content}</div></div>`, 0, 1],
                ['', 3], ['', 5], ['', 7], ['', 9], ['', 11], ['<p>after</p>', 14]
            ]);
            await waitForReconciliation();

            const shown = preview.container.querySelector('.pem-fenced-div-content') as HTMLElement;
            expect(Array.from(shown.children, child => child.textContent))
                .toEqual(['intro', 'TermTextTerm 2Text 2', 'outro']);
            expect(getLists(preview.container)).toEqual([['Term', 'Text', 'Term 2', 'Text 2']]);
            expect(preview.container.textContent).toContain('after');
        });

        it('shows the content of a section again which is no part of its list anymore', async () => {
            const { text: original, sections } = createNote(4);
            text = original;
            await show(sections);

            text = original.replace('Term 1\n:   Text 1', 'text\n');
            await show([sections[0], ['<p>text</p>', 3], sections[2], sections[3]]);
            expect(getLists(preview.container)).toEqual([
                ['Term 0', 'Text 0'], ['Term 2', 'Text 2', 'Term 3', 'Text 3']
            ]);
            expect(Array.from(preview.container.children, ({ textContent }) => textContent))
                .toEqual(['Term 0Text 0', 'text', 'Term 2Text 2Term 3Text 3', '']);

            // Obsidian keeps the elements of the last ones, which are code now.
            text = 'text';
            await show([sections[3]].map(([html]) => [html, 0]));
            expect(preview.container.textContent).toBe('Term 3:   Text 3');
        });
    });

    it('stops without positions, as in embedded notes', async () => {
        const { text } = createNote(2);
        const container = document.createElement('div');
        container.className = 'markdown-preview-section';
        container.append(...parseHtml('<p>Term 0<br>:   Text 0</p><p>Term 1<br>:   Text 1</p>'));
        document.body.append(container);
        const app = makeReadable(createApp(), () => text);
        const config = { enableListsWithoutPrecedingBlankline: true } as ProcessorConfig;
        const context = {
            sourcePath: 'note.md',
            addChild: jest.fn(),
            getSectionInfo: () => ({ text, lineStart: 0, lineEnd: 4 })
        } as unknown as MarkdownPostProcessorContext;

        processReadingMode(container, context, config, app);
        await waitForReconciliation();
        const renders = renderMock.mock.calls.length;
        await waitForReconciliation();

        expect(getLists(container)).toEqual([['Term 0', 'Text 0', 'Term 1', 'Text 1']]);
        expect(renderMock.mock.calls.length).toBe(renders);
        container.remove();
    });
});
