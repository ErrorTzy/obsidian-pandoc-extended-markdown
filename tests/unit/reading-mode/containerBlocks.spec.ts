import { MarkdownRenderer } from 'obsidian';

import { CSS_CLASSES } from '../../../src/core/constants';
import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { refreshTablePreviews } from '../../../src/reading-mode/features/tables/processor';
import { createSections, renderMarkdown } from './fakeMarkdown';
import { FakePreview, SectionInput } from './tables/fakePreview';

const renderMock = MarkdownRenderer.render as jest.Mock;
const originalRender = renderMock.getMockImplementation();

/** What Pandoc writes into no HTML, or only this plugin does. */
const OWN_MARKUP = /<span class="[^"]*(?:indicator|list-bullet)[^"]*">.*?<\/span>|<!---->| [a-z-]+="[^"]*"|\n/g;
const TITLE = /<div class="pem-fenced-div-title"[^>]*>.*?<\/div>/g;
/** The two elements of a fenced div are one to Pandoc. */
const DIV = /<div class="pem-fenced-div [^>]*><div class="pem-fenced-div-content">/g;

/**
 * Quotes, list items, and footnotes, whose blocks Obsidian does not tell apart. All expected
 * HTML is what Pandoc makes of the same note, except for line breaks.
 */
describe('blocks in containers', () => {
    let preview: FakePreview;
    let text = '';

    const show = async (note: string, sections: SectionInput[] = createSections(note)): Promise<void> => {
        text = note;
        preview.render(note, sections);
        await new Promise(resolve => window.setTimeout(resolve, 60));
    };
    const getHtml = (selector?: string): string =>
        (selector ? preview.container.querySelector(selector)?.innerHTML ?? '' : preview.html)
            .replace(TITLE, '').replace(DIV, '<div>').replace(/<\/div><\/div>/g, '</div>')
            .replace(OWN_MARKUP, '');
    const getTitles = (): string[] =>
        Array.from(preview.container.querySelectorAll(`.${CSS_CLASSES.FENCED_DIV_TITLE}`),
            title => title.textContent ?? '');

    beforeEach(() => {
        renderMock.mockImplementation(renderMarkdown);
        preview = new FakePreview();
        Object.assign(preview.app.workspace, { getActiveFile: () => ({ path: 'note.md' }) });
        Object.assign(preview.app.vault, { cachedRead: () => Promise.resolve(text) });
        document.body.append(preview.container.parentElement as HTMLElement);
    });

    afterEach(() => {
        preview.unload();
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
        renderMock.mockImplementation(originalRender);
    });

    describe('fenced divs', () => {
        it.each([
            ['> ::: note\n> in *a*\n> :::', '<blockquote><div><p>in <em>a</em></p></div></blockquote>'],
            ['> x\n>\n> ::: note\n>\n> - l\n>\n> :::\n>\n> y',
                '<blockquote><p>x</p><div><ul><li>l</li></ul></div><p>y</p></blockquote>'],
            ['> ::: a\n> x\n>\n> > ::: b\n> > y\n> > :::\n>\n> :::',
                '<blockquote><div><p>x</p><blockquote><div><p>y</p></div></blockquote></div></blockquote>'],
            ['> ::: a\n> ::: b\n> x\n> :::\n> :::', '<blockquote><div><div><p>x</p></div></div></blockquote>'],
            ['- a\n\n  ::: note\n  in\n  :::\n\n  rest\n- b',
                '<ul><li><p>a</p><div><p>in</p></div><p>rest</p></li><li><p>b</p></li></ul>'],
            ['1. ::: note\n   in\n   :::\n2. b', '<ol><li><div><p>in</p></div></li><li>b</li></ol>']
        ])('are shown: %j', async (note, html) => {
            await show(note);
            expect(getHtml()).toBe(html);
        });

        it.each([
            ['> ::: note\n> in\n\nafter', '<blockquote><div><p>in</p></div></blockquote>|<p>after</p>'],
            ['- a\n\n  ::: note\n  in\n\n- b', '<ul><li><p>a</p><div><p>in</p></div></li><li><p>b</p></li></ul>']
        ])('end with their container if they are not closed: %j', async (note, html) => {
            await show(note);
            expect(getHtml()).toBe(html);
        });

        it.each(['> x\n> ::: note\n> :::', '- a\n  ::: note\n  b', '- a\n\n   ::: note\n   b'])(
            'are text where Pandoc does not start one: %j', async note => {
                await show(note);
                expect(preview.container.textContent).toContain('::: note');
                expect(preview.container.querySelector('.pem-fenced-div')).toBeNull();
            });

        it('do not end a div around their container', async () => {
            await show('::: a\n\n> x\n>\n> :::\n\ny\n\n:::\n\nz');
            expect(preview.container.querySelector('.pem-fenced-div blockquote')?.textContent).toBe('x:::');
            expect(preview.container.querySelector('.pem-fenced-div')?.textContent).toContain('y');
            expect(preview.container.querySelector('.pem-fenced-div')?.textContent).not.toContain('z');
        });

        it('are told from the fences of a div around their container', async () => {
            await show('::: a\n- x\n\n  ::: b\n  in\n  :::\n- y\n:::\n\nz');
            expect(getHtml()).toBe('<div><ul><li><p>x</p><div><p>in</p></div></li><li><p>y</p></li></ul></div>||<p>z</p>');
        });

        it('are numbered along with others, and after edits', async () => {
            const theorem = (id: string): string => `::: {.theorem #${id} title="Theorem &"}\nx\n:::`;
            const note = [
                theorem('a'), '', theorem('b').replace(/^/gm, '> '), '', theorem('c'), '', '@a, @b, @c'
            ].join('\n');
            await show(note);
            expect(getTitles()).toEqual(['Theorem 1', 'Theorem 2', 'Theorem 3']);
            expect(preview.container.textContent).toContain('Theorem 1, Theorem 2, Theorem 3');

            await show(note.slice(note.indexOf('>')));
            refreshTablePreviews(preview.app);
            expect(getTitles()).toEqual(['Theorem 1', 'Theorem 2']);
            expect(preview.container.textContent).toContain('@a, Theorem 1, Theorem 2');
        });

        it('keep the lines of tasks in them', async () => {
            await show('x\n\n- a\n\n  ::: note\n  - b\n\n    ::: tip\n    - c\n    :::\n  :::');
            expect(Array.from(preview.container.querySelectorAll('li'), item => item.dataset.line))
                .toEqual(['0', '3', '6']);
        });

        it('are not shown if they are turned off', async () => {
            preview.settings = { enableFencedDivs: false };
            await show('> ::: note\n> in\n> :::');
            expect(getHtml()).toBe('<blockquote><p>::: note<br>in<br>:::</p></blockquote>');
        });
    });

    describe('definition lists', () => {
        it.each([
            ['- a\n\n  T\n\n  :   d\n\n      e\n\n  rest',
                '<ul><li><p>a</p><dl><dt>T</dt><dd><p>d</p><p>e</p></dd></dl><p>rest</p></li></ul>'],
            ['1. x\n\n   T\n   :   d *e*\n   :   f',
                '<ol><li><p>x</p><dl><dt>T</dt><dd>d <em>e</em></dd><dd>f</dd></dl></li></ol>'],
            ['- > T\n  > :   d\n- b',
                '<ul><li><blockquote><dl><dt>T</dt><dd>d</dd></dl></blockquote></li><li>b</li></ul>'],
            ['- T\n  :   - x\n      - y\n- b',
                '<ul><li><dl><dt>T</dt><dd><ul><li>x</li><li>y</li></ul></dd></dl></li><li>b</li></ul>'],
            ['> T\n> :   - x\n>\n> U\n> :   z',
                '<blockquote><dl><dt>T</dt><dd><ul><li>x</li></ul></dd><dt>U</dt><dd>z</dd></dl></blockquote>'],
            ['> ::: note\n> T\n> :   d\n> :::',
                '<blockquote><div><dl><dt>T</dt><dd>d</dd></dl></div></blockquote>']
        ])('are shown: %j', async (note, html) => {
            await show(note);
            expect(getHtml()).toBe(html);
        });

        it('have divs in them', async () => {
            await show('T\n\n:   ::: {.note title="N"}\n    x\n    :::\n\n    y');
            expect(getHtml('dl')).toBe('<dt>T</dt><dd><div><p>x</p></div><p>y</p></dd>');
            expect(getTitles()).toEqual(['N']);
        });
    });

    it('are shown in footnotes', async () => {
        const reference = '<p>a<sup><a data-footref="n" href="#fn-1">[1]</a></sup></p>';
        const note = (content: string): string =>
            `<section class="footnotes"><ol><li id="fn-1">${content}</li></ol></section>`;
        await show('a[^n]\n\n[^n]: note\n\n    ::: tip\n    T\n    :   d\n    :::', [
            [reference, 0], [note('<p>note</p><p>::: tip<br>T<br>:   d<br>:::</p>'), 6]
        ]);
        expect(getHtml('li')).toBe('<p>note</p><div><dl><dt>T</dt><dd>d</dd></dl></div>');
    });

    it('do not change while nothing else does', async () => {
        await show('> ::: note\n> T\n> :   d\n> :::\n\nafter');
        const renders = renderMock.mock.calls.length;
        const { html } = preview;
        refreshTablePreviews(preview.app);
        await show(text);
        expect(preview.html).toBe(html);
        expect(renderMock.mock.calls.length).toBe(renders);
    });

    it('are rendered again after an edit', async () => {
        await show('> ::: note\n> x\n> :::\n\nafter');
        await show('> ::: note\n> y\n> :::\n\nafter');
        expect(getHtml()).toBe('<blockquote><div><p>y</p></div></blockquote>|<p>after</p>');
        await show('> y\n\nafter');
        expect(getHtml()).toBe('<blockquote><p>y</p></blockquote>|<p>after</p>');
    });
});
