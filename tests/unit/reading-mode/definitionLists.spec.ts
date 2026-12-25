import { MarkdownRenderer } from 'obsidian';

import { CSS_CLASSES } from '../../../src/core/constants';
import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { refreshReadingPreviews } from '../../../src/reading-mode/processor';
import { createSections, renderMarkdown } from './fakeMarkdown';
import { FakePreview, SectionInput, settle } from './tables/fakePreview';

const renderMock = MarkdownRenderer.render as jest.Mock;
const originalRender = renderMock.getMockImplementation();

/** What Pandoc makes of a note is compared in `pandocReadingModeOracle.spec.ts`. */
describe('definition lists', () => {
    let preview: FakePreview;

    const show = async (note: string, sections: SectionInput[] = createSections(note)): Promise<void> => {
        preview.render(note, sections);
        await settle();
    };
    /** Get the text of each block, and the terms and definitions of lists. */
    const getContent = (): (string | string[])[] =>
        Array.from(preview.container.children).flatMap(block => {
            const lists = Array.from(block.querySelectorAll('dl')).map(list =>
                Array.from(list.children, child => child.textContent?.trim() ?? ''));
            return lists.length > 0 ? lists : block.textContent?.trim() || [];
        });
    const find = (selector: string): HTMLElement =>
        preview.container.querySelector<HTMLElement>(selector) as HTMLElement;
    const countRenders = async (action: () => void): Promise<number> => {
        renderMock.mockClear();
        action();
        await settle();
        return renderMock.mock.calls.length;
    };

    const usePreview = (...options: ConstructorParameters<typeof FakePreview>): void => {
        preview?.unload();
        preview = new FakePreview(...options);
        document.body.replaceChildren(preview.container.parentElement as HTMLElement);
    };

    beforeEach(() => {
        renderMock.mockImplementation(renderMarkdown);
        usePreview();
    });

    afterEach(() => {
        preview.unload();
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
        renderMock.mockImplementation(originalRender);
    });

    it.each([
        ['a paragraph with two lines', 'A\nTerm\n: a', ['A  Term  : a']],
        ['a heading', '# H\n: a', ['H', ': a']],
        ['the text of a quote', '> Term\n: a\n\nb\n\n> Term\n> : c', ['Term  : a', 'b', ['Term', 'c']]],
        ['code', 'Term\n\n    code\n\n:   a', ['Term', 'code', ':   a']]
    ])('have no term which is %s', async (_name, note, content) => {
        await show(note);
        expect(getContent().map(block => typeof block === 'string' ? block.replace(/\n/g, '  ') : block))
            .toEqual(content);
    });

    it('are left as they are if they are turned off', async () => {
        preview.settings = { enableDefinitionLists: false };
        await show('Term\n: a');
        expect(getContent()).toEqual(['Term\n: a']);
    });

    it('render each term and definition once', async () => {
        const note = 'text\n\nA\n\n:   1\n\nB\n\n:   2';
        expect(await countRenders(() => preview.render(note, createSections(note)))).toBe(4);
        expect(getContent()).toEqual(['text', ['A', '1', 'B', '2']]);
        expect(await countRenders(() => refreshReadingPreviews(preview.app))).toBe(0);
    });

    it('are shown once all of their sections are rendered', async () => {
        preview.firstLateSection = 3;
        await show('text\n\nA\n\n:   1\n\nB\n\n:   2\n\nafter');
        expect(getContent()).toEqual(['text']);

        preview.renderRest();
        await settle();
        expect(getContent()).toEqual(['text', ['A', '1', 'B', '2'], 'after']);
    });

    it('are shown in parts if they are long', async () => {
        const note = Array.from({ length: 50 }, (_, index) => `Term ${index}\n: ${index}\n`).join('\n');
        await show(note);
        expect(getContent().map(({ length }) => length)).toEqual([40, 40, 20]);

        const changed = note.replace(': 25', ': changed');
        expect(await countRenders(() => preview.render(changed, createSections(changed)))).toBe(40);
        expect(getContent()[1]).toContain('changed');
    });

    it('follow edits', async () => {
        const before = 'text\n\nTerm\n\n:   a\n\nafter';
        await show(before);
        await show(before.replace('a\n', 'b\n'));
        expect(getContent()).toEqual(['text', ['Term', 'b'], 'after']);
        await show(before.replace(':   a', 'a'));
        expect(getContent()).toEqual(['text', 'Term', 'a', 'after']);
        await show(before);
        expect(getContent()).toEqual(['text', ['Term', 'a'], 'after']);

        // Obsidian keeps all elements, although another paragraph is the term now.
        await show(`${before}\n\nTerm\n\n:   a`);
        await show(`${before.replace(':   a', 'b')}\n\nTerm\n\n:   a`);
        expect(getContent()).toEqual(['text', 'Term', 'b', 'after', ['Term', 'a']]);
    });

    it.each([
        ['an embedded note', [true, true]],
        ['a card of a canvas', [true, false, true]],
        ['an unknown version of Obsidian', [false]]
    ])('are shown in %s', async (_name, options) => {
        usePreview(...options as ConstructorParameters<typeof FakePreview>);
        await show('Term\n\n:   a\n\nafter');
        expect(getContent()).toEqual([['Term', 'a'], 'after']);
    });

    it('stay with their embedded note', async () => {
        const embed = '<p><span class="internal-embed"><dl><dt>Other</dt><dd>b</dd></dl></span></p>';
        await show('Term\n\n:   a\n\n![[other]]', [['<p>Term</p>', 0], ['<p>:   a</p>', 2], [embed, 4]]);
        expect(getContent()).toEqual([['Term', 'a'], ['Other', 'b']]);
    });

    it('are shown whatever another plugin made of their text', async () => {
        await show('Term\n:   a', [['<p>Rendered by<br>another plugin</p>', 0, 1]]);
        expect(getContent()).toEqual([['Term', 'a']]);
    });

    it('are shown in a fenced div', async () => {
        await show('::: note\nintro\n\nTerm\n\n:   a\n\nin\n\n:::\n\nafter');
        // Divs take their sections in a later frame.
        await new Promise(resolve => window.setTimeout(resolve, 60));
        expect(find('.pem-fenced-div-content').textContent).toBe('introTermain');
        expect(preview.container.querySelectorAll('dl')).toHaveLength(1);
        expect(preview.container.textContent).not.toContain(':');
    });

    it('have the inline syntax of this plugin', async () => {
        await show('Term^2^\n:   H~2~O a--b');
        expect(find('dt sup').textContent).toBe('2');
        expect(find('dd sub').textContent).toBe('2');
        expect(find('dd').textContent).toBe('H2O a–b');
    });

    it.each([
        ['one custom label', '{::P} a', ['(P)\ta']],
        ['custom labels', '{::P} a\n    {::Q} b', ['(P)\ta', '(Q)\tb']]
    ])('have a paragraph for each item with %s', async (_name, definition, items) => {
        preview.settings = { enableCustomLabelLists: true };
        await show(`Term\n:   ${definition}`);
        expect(Array.from(find('dd').querySelectorAll(`:scope > p.${CSS_CLASSES.CUSTOM_LABEL_ITEM}`),
            ({ textContent }) => textContent)).toEqual(items);
    });

    it('have the current numbers of examples', async () => {
        const note = '(@a) x\n\nTerm (@a)\n:   see (@a)';
        const getReferences = (): (string | null)[] => Array.from(
            preview.container.querySelectorAll(`dl .${CSS_CLASSES.EXAMPLE_REF}`), ({ textContent }) => textContent);
        await show(note);
        expect(getReferences()).toEqual(['(1)', '(1)']);
        await show(`(@b) y\n\n${note}`);
        expect(getReferences()).toEqual(['(2)', '(2)']);
    });

    it('have the references to footnotes which Obsidian rendered', async () => {
        const createReference = (label: string, text: string): string =>
            `<sup class="footnote-ref" data-footnote-id="fnref-${label}" id="fnref-${label}">` +
            `<a href="#fn-${label}" class="footnote-link" data-footref="${label}">[${text}]</a></sup>`;
        const [first, second] = [createReference('a', '1'), createReference('b', '2')];
        await show('Term[^a]\n:   b[^b] `[^a]`\n\n[^a]: one\n[^b]: two', [
            [`<p>Term${first}<br>:   b${second} <code>[^a]</code></p>`, 0, 1],
            ['<section class="footnotes"><ol><li>one</li><li>two</li></ol></section>', 4]
        ]);
        expect(find('dt').innerHTML).toBe(`Term${first}`);
        expect(find('dd').innerHTML).toBe(`b${second} <code>[^a]</code>`);
    });

    it('have paragraphs where text would run together', async () => {
        // Pandoc has no paragraphs here, as there is no blank line after the term.
        await show('Term\n:   a\n\n    b');
        expect(find('dd').innerHTML).toBe('<p>a</p><p>b</p>');
    });

    // All expected HTML is what Pandoc makes of the definition, except for the backslash.
    it.each([
        ['one  \ntwo\nthree', 'one<br>two three'],
        ['one\\\ntwo <br> three', 'one<br>two<br>three'],
        ['a ` tick  \nnext', 'a ` tick<br>next'],
        ['a \\` tick  \nnext` x', 'a \\` tick<br>next` x'],
        ['`a  \n<br>b` c', '<code>a &lt;br&gt;b</code> c'],
        ['``` x ``` one  \ntwo', '<code>x</code> one<br>two'],
        ['one  \n- two', 'one<ul><li>two</li></ul>'],
        ['```\none  \ntwo', '``` one<br>two']
    ])('keep the line breaks of %j', async (definition, html) => {
        await show(`Term\n:   ${definition.replace(/\n(?=.)/g, '\n    ')}`);
        expect(find('dd').innerHTML.replace(/<\/?span[^>]*>| [a-z-]+="[^"]*"/g, '').replace(/\s+/g, ' ')
            .replace(/ ?(<br>|<\/?(?:p|ul|li)>) ?/g, '$1')).toBe(html);
    });
});
