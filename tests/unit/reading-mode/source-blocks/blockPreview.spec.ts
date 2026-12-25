import { MarkdownRenderer, TFile } from 'obsidian';

import { refreshReadingPreviews } from '../../../../src/reading-mode/processor';
import { refreshBlockPreviews } from '../../../../src/reading-mode/source-blocks/processor';
import { FakePreview, SectionInput, mockHtmlRendering, settle } from '../fakePreview';

const HTML_TABLE = '<table class="pem-table"><thead><tr><th style="text-align: left;">A</th>' +
    '<th style="text-align: left;">B</th></tr></thead><tbody><tr>' +
    '<td style="text-align: left;">1</td><td style="text-align: left;">2</td></tr></tbody></table>';
const TABLE = 'A    B\n---  ---\n1    2';
const waitForDivs = () => new Promise(resolve => window.setTimeout(resolve, 100));

function tableSections(line: number, row = '1    2'): SectionInput[] {
    return [['<p>A    B</p>', line], ['<hr>', line + 1], [`<p>${row}</p>`, line + 2]];
}

describe.each([
    ['with the sections of the renderer', true],
    ['with the public API only', false]
])('tables in reading mode sections, %s', (_name, exposesSections) => {
    const renderMock = MarkdownRenderer.render as jest.Mock;
    const original = renderMock.getMockImplementation();
    let preview: FakePreview;

    beforeEach(() => {
        renderMock.mockClear();
        mockHtmlRendering();
        preview = new FakePreview(exposesSections);
    });

    afterEach(() => renderMock.mockImplementation(original));

    it('shows a table in its last section, before Obsidian measures heights', () => {
        preview.render(`${TABLE}\n\ntext`, [...tableSections(0), ['<p>text</p>', 4]]);

        expect(preview.html).toBe(`||${HTML_TABLE}|<p>text</p>`);
        expect(preview.classes).toEqual(['el-table', 'el-table', 'el-table', 'el-p']);
    });

    it('replaces the native rendering of a pipe table', () => {
        preview.render('| A |\n|--:|\n| 1 |\n\n: Cap', [
            ['<table><tbody><tr><td align="right">1</td></tr></tbody></table>', 0, 2],
            ['<p>: Cap</p>', 4]
        ]);

        expect(preview.html).toBe('|<table class="pem-table"><caption>Cap</caption><thead><tr>' +
            '<th style="text-align: right;">A</th></tr></thead><tbody><tr>' +
            '<td style="text-align: right;">1</td></tr></tbody></table>');
    });

    it('processes the syntax of this plugin in cells', () => {
        preview.render(`${TABLE}^2^`, tableSections(0, '1    2^2^'));

        expect(preview.container.querySelector('td sup.pem-superscript')?.textContent).toBe('2');
    });

    it('shows the raw sections again when a table ends', async () => {
        preview.render(TABLE, tableSections(0));
        preview.render('A    B\ntext\n1    2', [['<p>A    B</p>', 0], ['<p>1    2</p>', 2]]);
        await settle();

        expect(preview.html).toBe('<p>A    B</p>|<p>1    2</p>');
        expect(preview.classes).toEqual(['el-p', 'el-p']);
    });

    it('makes a table of sections which Obsidian did not render again', async () => {
        preview.render('A    B\n\n---\n\n1    2', [['<p>A    B</p>', 0], ['<hr>', 2], ['<p>1    2</p>', 4]]);
        preview.render(`${TABLE}\n\nnew`, [...tableSections(0), ['<p>new</p>', 4]]);
        await settle();

        expect(preview.html).toBe(`||${HTML_TABLE}|<p>new</p>`);
    });

    it('replaces a table after an edit of one of its sections', async () => {
        preview.render(TABLE, tableSections(0));
        preview.render(TABLE.replace('2', '9'), tableSections(0, '1    9'));
        await settle();

        expect(preview.html).toBe(`||${HTML_TABLE.replace('2<', '9<')}`);
    });

    it('does not render a table again after edits elsewhere', async () => {
        preview.render(TABLE, tableSections(0));
        const table = preview.container.querySelector('table');
        preview.render(`new\n\n${TABLE}`, [['<p>new</p>', 0], ...tableSections(2)]);
        await settle();

        expect(preview.container.querySelector('table')).toBe(table);
    });

    it('drops a deleted caption, though no section was rendered', async () => {
        preview.render(`${TABLE}\n\n: Cap`, [...tableSections(0), ['<p>: Cap</p>', 4]]);
        expect(preview.container.querySelector('caption')?.textContent).toBe('Cap');

        preview.render(`${TABLE}\n\nx`, [...tableSections(0), ['<p>x</p>', 4]]);
        await settle();

        expect(preview.html).toBe(`||${HTML_TABLE}|<p>x</p>`);
    });

    it('follows changed settings when Obsidian renders all sections again', async () => {
        preview.render(TABLE, tableSections(0));
        preview.settings = { enableSimpleTables: false };
        preview.rerender();
        await settle();
        expect(preview.html).toBe('<p>A    B</p>|<hr>|<p>1    2</p>');
        expect(preview.classes).toEqual(['el-p', 'el-hr', 'el-p']);

        preview.settings = {};
        preview.rerender();
        await settle();
        expect(preview.html).toBe(`||${HTML_TABLE}`);
        expect(preview.container.querySelectorAll('table')).toHaveLength(1);
    });

    it('renders the list around a table again', () => {
        renderMock.mockImplementation((_app, _markdown: string, target: HTMLElement) => {
            target.innerHTML = '<ul><li><p>a</p><pre class="pem-block-placeholder-0">.</pre></li></ul>';
            return Promise.resolve();
        });
        preview.render(`- a\n\n${TABLE.replace(/^/gm, '  ')}`, [
            ['<ul><li data-line="0"><p>a</p><p>A    B</p><hr><p>1    2</p></li></ul>', 0, 4]
        ]);

        const item = preview.container.querySelector('li');
        expect(item?.querySelector(':scope > table')?.outerHTML).toBe(HTML_TABLE);
        expect(item?.dataset.line).toBe('0');
        expect(renderMock.mock.calls[0][1])
            .toBe('- a\n\n  <pre class="pem-block-placeholder-0">\n  .\n  </pre>');
        expect(preview.classes).toEqual(['el-ul']);
    });

    it('leaves tables alone which only Obsidian recognizes', () => {
        const native = '<table><tbody><tr><td>1</td></tr></tbody></table>';
        preview.render('text\n| A |\n|---|\n| 1 |', [[`<p>text</p>${native}`, 0, 3]]);

        expect(preview.html).toBe(`<p>text</p>${native}`);
    });

    it('moves a table into the open fenced div, and keeps it there after an edit', async () => {
        const text = `::: note\n\n${TABLE}\n\n:::`;
        const sections = (row?: string): SectionInput[] =>
            [['<p>::: note</p>', 0], ...tableSections(2, row), ['<p>:::</p>', 6]];
        preview.render(text, sections());
        document.body.append(preview.container);
        await waitForDivs();
        const content = preview.container.querySelector('.pem-fenced-div-content');
        const getTables = (): string[] => Array.from(content?.children ?? [], ({ outerHTML }) => outerHTML);
        expect(getTables()).toEqual([HTML_TABLE]);

        preview.render(text.replace('2', '9'), sections('1    9'));
        await waitForDivs();

        expect(getTables()).toEqual([HTML_TABLE.replace('2<', '9<')]);
        expect(preview.container.querySelectorAll('table')).toHaveLength(1);
        preview.container.remove();
    });

    it('keeps a table in the div which the fence in a comment before it starts', async () => {
        const getText = (url: string): string =>
            `%%\n\n::: note\n\n%%\n\n| [l] |\n|---|\n| 1 |\n\n:::\n\n[l]: ${url}`;
        const sections: SectionInput[] = [['<table></table>', 6, 8], ['<p>:::</p>', 10]];
        document.body.append(preview.container.parentElement as HTMLElement);
        const getTables = (): HTMLElement[] => Array.from(preview.container.querySelectorAll('table'));
        const isInDiv = (table: HTMLElement): boolean => table.closest('.pem-fenced-div-content') !== null;
        preview.render(getText('u'), sections);
        await waitForDivs();
        const before = getTables();
        expect(before.map(isInDiv)).toEqual([true]);

        // Obsidian renders nothing, as the HTML of all sections is the same.
        preview.render(getText('v'), sections);
        refreshReadingPreviews(preview.app);
        await waitForDivs();

        expect(getTables().map(isInDiv)).toEqual([true]);
        expect(getTables()).not.toEqual(before);
        preview.container.parentElement?.remove();
    });

    it('empties a section which joins a block that stays the same', async () => {
        const [first, second]: string[] = ['<p>Term<br>:   def</p>', '<p>Term<br>:   other</p>'];
        const show = async (text: string, sections: SectionInput[]): Promise<number[]> => {
            preview.render(text, sections);
            refreshReadingPreviews(preview.app);
            await waitForDivs();
            return Array.from(preview.container.children, section => section.querySelectorAll('dt').length);
        };
        document.body.append(preview.container.parentElement as HTMLElement);

        const definitions = 'Term\n:   def\n\nTerm\n:   other';
        expect(await show(`Term\n:   def\n\ntext\n\n${definitions}`,
            [[first, 0, 1], ['<p>text</p>', 3], [first, 5, 6], [second, 8, 9]])).toEqual([1, 0, 0, 2]);
        // Obsidian keeps the first section for the lines of the third one, which it removes.
        expect(await show(definitions, [[first, 0, 1], [second, 3, 4]])).toEqual([0, 2]);
        preview.container.parentElement?.remove();
    });

    it('renders the table of a footnote, followed by the way back', () => {
        const back = '<a href="#fnref-1" class="footnote-backref">↩</a>';
        const table = '<pre class="pem-block-placeholder-0">.</pre>';
        renderMock.mockImplementation((_app, _markdown: string, target: HTMLElement) => {
            target.innerHTML = `<p>First</p>${table}`;
            return Promise.resolve();
        });
        preview.render(`x[^a]\n\n[^a]: First\n\n${TABLE.replace(/^/gm, '    ')}`, [
            ['<p>x<sup><a data-footref="a" href="#fn-1">[1]</a></sup></p>', 0],
            [`<section class="footnotes"><ol><li id="fn-1"><p>First</p><p>A B</p><hr><p>1 2${back}</p></li></ol></section>`, 6]
        ]);

        expect(preview.container.querySelector('li')?.innerHTML)
            .toBe(`<p>First</p>${HTML_TABLE}${back}`);
    });

    describe('refreshing', () => {
        const refresh = (file?: TFile): void => refreshBlockPreviews(preview.app, file);

        it('follows an edit for which Obsidian rendered nothing', () => {
            const wide = 'A    B\n---- ---\n1    2';
            preview.render(wide, tableSections(0));
            expect(preview.container.querySelector('th')?.style.textAlign).toBe('left');

            preview.render(wide.replace('---- ', '-    '), tableSections(0));
            refresh(preview.file);

            expect(preview.container.querySelector('th')?.style.textAlign).toBe('');
        });

        it('shows the sections of a table which never became complete', () => {
            preview.render(TABLE, tableSections(0).slice(0, 2));
            expect(preview.html).toBe('|');

            refresh();
            expect(preview.html).toBe('<p>A    B</p>|<hr>');

            preview.render(TABLE, tableSections(0));
            expect(preview.html).toBe(`||${HTML_TABLE}`);
        });

        it('does nothing for other files, or if nothing has changed', () => {
            preview.render(TABLE, tableSections(0));
            preview.searches = 0;
            refresh({ path: 'other.md' } as TFile);
            expect(preview.searches).toBe(0);

            refresh(preview.file);
            preview.searches = 0;
            refresh(preview.file);
            refresh();
            expect(preview.searches).toBeLessThanOrEqual(2);
        });
    });
});

describe('blocks which were replaced in a div', () => {
    beforeEach(() => mockHtmlRendering());

    it('are taken along when a div ends elsewhere', async () => {
        const preview = new FakePreview();
        const list = '(a) one\n(b) two';
        const html = '<p>(a) one<br>(b) two</p>';
        const show = async (between: string, line: number): Promise<string[]> => {
            preview.render(`::: tip\n\n::: note\n\n${list}\n\n${between}${list}`,
                [['<p>::: tip</p>', 0], ['<p>::: note</p>', 2], [html, 4, 5], [html, line, line + 1]]);
            refreshReadingPreviews(preview.app);
            await waitForDivs();
            return Array.from(preview.container.querySelectorAll('ol'), element => `${element.start} in ${
                element.closest('[data-pandoc-div-classes]')?.getAttribute('data-pandoc-div-classes')}`);
        };
        document.body.append(preview.container.parentElement as HTMLElement);

        expect(await show('%%\n:::\n%%\n\n', 11)).toEqual(['1 in note', '1 in tip']);
        // The second list gets another number and div, but Obsidian renders nothing.
        expect(await show('', 7)).toEqual(['1 in note', '3 in note']);
        preview.container.parentElement?.remove();
    });
});

describe('long notes in reading mode', () => {
    /** Paragraphs with a table after each of them. */
    function createNote(count: number): { text: string; sections: SectionInput[] } {
        const parts = Array.from({ length: count }, (_, index) => ({
            text: `text ${index}\n\n${TABLE}\n`,
            sections: [[`<p>text ${index}</p>`, 6 * index], ...tableSections(6 * index + 2)]
        }));
        return {
            text: parts.map(({ text }) => text).join('\n'),
            sections: parts.flatMap(({ sections }) => sections as SectionInput[])
        };
    }

    it('does not search all sections for each of them after an edit', async () => {
        const preview = new FakePreview();
        // Without a file to read, definition lists look up each section by themselves.
        preview.settings = { enableDefinitionLists: false };
        const { text, sections } = createNote(50);
        preview.render(text, sections);
        const tables = Array.from(preview.container.querySelectorAll('table'));
        expect(tables).toHaveLength(50);
        preview.searches = 0;

        preview.render(`new\n\n${text}`, [
            ['<p>new</p>', 0],
            ...sections.map(([html, line]): SectionInput => [html, line + 2])
        ]);
        await settle();
        refreshBlockPreviews(preview.app, preview.file);

        // Only the new section is looked up, for its own context.
        expect(preview.searches).toBeLessThan(10);
        expect(Array.from(preview.container.querySelectorAll('table'))).toEqual(tables);
    });
});
