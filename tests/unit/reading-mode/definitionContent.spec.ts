import { App, MarkdownRenderer } from 'obsidian';

import { CSS_CLASSES } from '../../../src/core/constants';
import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { renderMarkdown } from './fakeMarkdown';
import { FakePreview, SectionInput, parseHtml } from './tables/fakePreview';

const renderMock = MarkdownRenderer.render as jest.Mock;
const originalRender = renderMock.getMockImplementation();

/** Render paragraphs and the item of a list like Obsidian, which shows line breaks. */
async function renderBlocks(_app: App, markdown: string, target: HTMLElement): Promise<void> {
    const isItem = markdown.startsWith('- ');
    const blocks = markdown.replace(/^- /, '').split(/\n\s*\n/)
        .map(block => block.split('\n').map(line => line.trim()).join('<br>\n'));
    const html = blocks.length === 1 && isItem
        ? blocks[0]
        : blocks.map(block => `<p>${block}</p>`).join('');
    target.append(...parseHtml(isItem ? `<ul><li>${html}</li></ul>` : html));
}

const createNoteReference = (label: string, text: string): string =>
    `<sup class="footnote-ref" data-footnote-id="fnref-${label}" id="fnref-${label}">` +
    `<a href="#fn-${label}" class="footnote-link" data-footref="${label}">[${text}]</a></sup>`;

describe('content of definition lists', () => {
    let preview: FakePreview;
    let text = '';

    const getList = (): HTMLElement => preview.container.querySelector('dl') as HTMLElement;
    const getDefinition = (): HTMLElement => preview.container.querySelector('dd') as HTMLElement;

    const show = async (note: string, sections: SectionInput[]): Promise<void> => {
        text = note;
        preview.render(note, sections);
        await new Promise(resolve => window.setTimeout(resolve, 150));
    };

    beforeEach(() => {
        renderMock.mockImplementation(renderBlocks);
        preview = new FakePreview();
        Object.assign(preview.app.workspace, { getActiveFile: () => ({ path: 'note.md' }) });
        Object.assign(preview.app.vault, { cachedRead: () => Promise.resolve(text) });
        document.body.append(preview.container);
    });

    afterEach(() => {
        preview.unload();
        preview.container.remove();
        pluginStateManager.clearAllStates();
        renderMock.mockImplementation(originalRender);
    });

    it('has the inline syntax of this plugin', async () => {
        await show('Term^2^\n:   H~2~O a--b', [['<p>Term^2^<br>:   H~2~O a--b</p>', 0, 1]]);

        expect(getList().querySelector('dt sup')?.textContent).toBe('2');
        expect(getDefinition().querySelector('sub')?.textContent).toBe('2');
        expect(getDefinition().textContent).toBe('H2O a–b');
        expect(getDefinition().querySelector('p')).toBeNull();
    });

    // All expected HTML is what Pandoc makes of the definition, except for the backslash.
    it.each([
        ['one  \ntwo\nthree', 'one<br>two three'],
        ['one\\\ntwo <br> three', 'one<br>two<br>three'],
        ['a ` tick  \nnext', 'a ` tick<br>next'],
        ['a \\` tick  \nnext` x', 'a \\` tick<br>next` x'],
        ['`a  \n<br>b` c', '<code>a &lt;br&gt;b</code> c'],
        ['``` x ``` one  \ntwo', '<code>x</code> one<br>two'],
        ['one  \n\ntwo', '<p>one</p><p>two</p>'],
        ['one  \n- two', 'one<ul><li>two</li></ul>'],
        ['```\none  \ntwo', '``` one<br>two']
    ])('keeps the line breaks of %j', async (definition, html) => {
        renderMock.mockImplementation(renderMarkdown);
        const note = `Term\n:   ${definition.replace(/\n(?=.)/g, '\n    ')}`;
        await show(note, [[`<p>${note.replace(/</g, '&lt;').replace(/\n+/g, '<br>')}</p>`, 0, note.split('\n').length - 1]]);

        expect(getDefinition().innerHTML.replace(/ class="[^"]*"/g, '').replace(/\s+/g, ' ')
            .replace(/ ?(<br>|<\/?(?:p|ul|li)>) ?/g, '$1')).toBe(html);
    });

    it('shows the current numbers of examples', async () => {
        const list: SectionInput[0] = '<p>Term (@a)<br>:   see (@a)</p>';
        await show('(@a) x\n\nTerm (@a)\n:   see (@a)', [['<p>(@a) x</p>', 0], [list, 2, 3]]);
        const getReferences = (): string[] => Array.from(
            getList().querySelectorAll(`.${CSS_CLASSES.EXAMPLE_REF}`), reference => reference.textContent ?? '');
        expect(getReferences()).toEqual(['(1)', '(1)']);

        await show('(@b) y\n\n(@a) x\n\nTerm (@a)\n:   see (@a)',
            [['<p>(@b) y</p>', 0], ['<p>(@a) x</p>', 2], [list, 4, 5]]);
        expect(getReferences()).toEqual(['(2)', '(2)']);
    });

    it.each([
        ['A.  x', 'B.  y', 'A'],
        ['iv. x', 'v.  y', 'i'],
        ['#.  x', '#.  y', '1'],
        ['(@q) x', '(@r) y', '1']
    ])('has a list which starts with %s', async (first, second, type) => {
        await show(`Term\n:   ${first}\n    ${second}`, [[`<p>Term<br>:   ${first}<br>${second}</p>`, 0, 2]]);

        const list = getDefinition().firstElementChild;
        expect([list?.tagName, list?.getAttribute('type') ?? '1']).toEqual(['OL', type]);
        expect(Array.from(list?.children ?? [], item => item.textContent?.trim())).toEqual(['x', 'y']);
        expect(getDefinition().textContent?.trim().replace(/\s+/g, '')).toBe('xy');
    });

    it('does not make a list of a term', async () => {
        await show('> Term\n\n: one\n: #. x', [
            ['<blockquote><p>Term</p></blockquote>', 0], ['<p>: one<br>: #. x</p>', 2, 3]
        ]);

        expect(getList().querySelector('dt')?.innerHTML).toBe(': one');
        expect(getDefinition().innerHTML).toMatch(/^<ol[^>]*><li[^>]*>x<\/li><\/ol>$/);
    });

    it('keeps the references to footnotes', async () => {
        const [first, second] = [createNoteReference('a', '1'), createNoteReference('b', '2')];
        await show('Term[^a]\n:   b[^b] `[^a]`\n\n[^a]: one\n[^b]: two', [
            [`<p>Term${first}<br>:   b${second} <code>[^a]</code></p>`, 0, 1],
            ['<section class="footnotes"><ol><li>one</li><li>two</li></ol></section>', 4]
        ]);

        expect(getList().querySelector('dt')?.innerHTML).toBe(`Term${first}`);
        expect(getDefinition().querySelector('sup')?.outerHTML).toBe(second);
        expect(getList().textContent).toBe('Term[1]b[2] `[^a]`');
    });
});
