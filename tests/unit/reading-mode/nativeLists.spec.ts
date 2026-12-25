import { MarkdownRenderer } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { refreshReadingPreviews } from '../../../src/reading-mode/processor';
import { createSections, renderMarkdown } from './fakeMarkdown';
import { FakePreview, SectionInput } from './tables/fakePreview';

const renderMock = MarkdownRenderer.render as jest.Mock;
const originalRender = renderMock.getMockImplementation();

/** Lists for which Obsidian and Pandoc have other rules. All expected HTML is what Pandoc makes. */
describe('native lists', () => {
    let preview: FakePreview;

    const wait = (duration = 60): Promise<void> =>
        new Promise(resolve => window.setTimeout(resolve, duration));
    const show = async (note: string, sections: SectionInput[] = createSections(note)): Promise<void> => {
        preview.render(note, sections);
        await wait();
    };
    const toPlainHtml = (html: string): string => html
        .replace(/\||<\/?span[^>]*>| start="1"| (?!start)[a-z-]+="[^"]*"/g, '').replace(/<br>\n?|\n/g, ' ')
        // Obsidian adds paragraphs to all items if there is a blank line between some of them.
        .replace(/<li><p>([^<]*)<\/p><\/li>/g, '<li>$1</li>');
    const getHtml = (): string => toPlainHtml(preview.html);
    const find = (selector: string): HTMLElement =>
        preview.container.querySelector<HTMLElement>(selector) as HTMLElement;
    const getItem = (text: string): HTMLElement => Array.from(preview.container.querySelectorAll('li'))
        .find(item => item.textContent?.trim().startsWith(text)) as HTMLElement;
    const useStrictLists = (isStrict = true): void => {
        preview.settings = {
            enableListsWithoutPrecedingBlankline: !isStrict,
            enableUnorderedListMarkerStyles: false
        };
    };

    const usePreview = (...options: ConstructorParameters<typeof FakePreview>): void => {
        preview?.unload();
        preview = new FakePreview(...options);
        document.body.replaceChildren(preview.container.parentElement as HTMLElement);
        useStrictLists();
    };

    beforeEach(() => {
        renderMock.mockImplementation(renderMarkdown);
        renderMock.mockClear();
        usePreview();
    });

    afterEach(() => {
        preview.unload();
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
        renderMock.mockImplementation(originalRender);
    });

    describe('without the blank line which they need', () => {
        it.each([
            ['nested items', 'Intro\n- a\n  1. b\n     - c\n- d', '<p>Intro - a 1. b - c - d</p>'],
            ['items with other indentation', 'Intro\n  - a\n  - b\n- c', '<p>Intro - a - b - c</p>'],
            ['several lists', 'Intro\n- a\n1. b\n\nend', '<p>Intro - a 1. b</p><p>end</p>'],
            ['tasks', 'Intro\n- [ ] a\n- b', '<p>Intro - [ ] a - b</p>'],
            ['formatted text on several lines', 'Intro\n- *a*\ncont\n  - `b_c`',
                '<p>Intro - <em>a</em> cont - <code>b_c</code></p>'],
            ['a fence in an item', 'Intro\n- a\n  ```\n  - code\n  ```\n- b',
                '<p>Intro - a <code>- code</code> - b</p>'],
            ['a quote before the list', 'Intro\n> quote\n- a', '<p>Intro &gt; quote - a</p>'],
            ['a quote in the list', 'Intro\n- a\n> quote\nmore', '<p>Intro - a &gt; quote more</p>'],
            ['a rule before the list', '> Intro\n***\n- a', '<blockquote><p>Intro *** - a</p></blockquote>'],
            ['a list in a quote', '> Intro\n> - a\n> - b', '<blockquote><p>Intro - a - b</p></blockquote>'],
            ['a list after a quote', '> Intro\n- a', '<blockquote><p>Intro - a</p></blockquote>'],
            ['a quote with nothing but the list', 'Intro\n>\n> - a', '<p>Intro &gt; &gt; - a</p>'],
            ['valid items after the list', 'Intro\n1. a\n2. b\n\n3. c', '<p>Intro 1. a 2. b</p><ol start="3"><li>c</li></ol>'],
            ['another block after the list', 'Intro\n- a\n\n  text\n\n- b',
                '<p>Intro - a</p><p>text</p><ul><li>b</li></ul>'],
            ['code after an item', 'Intro\n- a\n\n      code\n\n- b',
                '<p>Intro - a</p><pre><code>  code </code></pre><ul><li>b</li></ul>'],
            ['a nested list after a blank line', 'Intro\n- a\n\n  - x\n- b', '<p>Intro - a</p><ul><li>x</li><li>b</li></ul>'],
            ['another nested list after a blank line', 'Intro\n- a\n\n  - x\n  1. y',
                '<p>Intro - a</p><ul><li>x</li></ul><ol><li>y</li></ol>'],
            ['a nested quote after a blank line', 'Intro\n- a\n  > b\n\n  > c',
                '<p>Intro - a &gt; b</p><blockquote><p>c</p></blockquote>']
        ])('shows %s as text of the paragraph', async (_description, note, html) => {
            await show(note);

            expect(getHtml()).toBe(html);
        });

        it.each([
            ['Intro A\n- same\n\nIntro B\n- same', '<p>Intro A - same</p><p>Intro B - same</p>'],
            ['Intro\n\n- same\n\nIntro\n- same\n\nIntro\n\n- same',
                '<p>Intro</p><ul><li>same</li></ul><p>Intro - same</p><p>Intro</p><ul><li>same</li></ul>'],
            ['text\n\n    - same\n\nIntro\n- same', '<p>text</p><pre><code>- same </code></pre><p>Intro - same</p>'],
            ['```\nIntro\n- same\n```\n\nIntro\n- same', '<pre><code>Intro - same </code></pre><p>Intro - same</p>']
        ])('tells items with the same text apart: %j', async (note, html) => {
            await show(note);

            expect(getHtml()).toBe(html);
        });

        it('reads the header of a table as it is, also if it starts like a quote', async () => {
            await show('> A    B\n------ ----\n1     2');
            expect(getHtml()).toContain('<th>&gt; A</th>');
        });

        it('shows them by default', async () => {
            useStrictLists(false);
            await show('Intro\n- a\n- b');

            expect(getHtml()).toBe('<p>Intro</p><ul><li>a</li><li>b</li></ul>');
            expect(renderMock).not.toHaveBeenCalled();
        });

        it('keeps the title of a callout', async () => {
            await show('> [!note] Title\n> Intro\n> - a\n>\n> Other\n> - b');

            expect(getHtml()).toBe('<div><div>Title</div><div><p>Intro - a</p><p>Other - b</p></div></div>');
        });

        it('keeps a list after the title of a callout', async () => {
            await show('> [!note] Title\n> - a\n> - b');

            expect(getHtml()).toBe('<div><div>Title</div><div><ul><li>a</li><li>b</li></ul></div></div>');
        });

        it('shows them as text in a fenced div', async () => {
            await show('::: note\nIntro\n- a\n  - b\n:::', [
                ['<p>::: note<br>\nIntro</p>', 0, 1],
                ['<ul><li data-line="0">a<ul><li data-line="1">b<br>\n:::</li></ul></li></ul>', 2, 4]
            ]);

            expect(find('.pem-fenced-div-content').children).toHaveLength(1);
            expect(find('.pem-fenced-div-content > p').textContent).toBe('Intro\n- a\n- b');
        });

        it('processes the syntax of this plugin in the new paragraph', async () => {
            useStrictLists();
            preview.settings.enableSuperSubscripts = true;
            await show('x^2^ and (@a)\n- (@b) H~2~O\n\n(@a) one\n\n(@b) two');

            expect(find('p').textContent).toBe('x2 and (1)\n- (2) H2O');
            expect(find('p').querySelectorAll('sup, sub')).toHaveLength(2);
        });
    });

    describe('after a quote without a blank line', () => {
        it.each([
            ['> - a\n- b\n  - c\n\n- d', '<blockquote><ul><li>a</li><li>b</li><li>c</li></ul></blockquote><ul><li>d</li></ul>'],
            ['> - a\n1. b', '<blockquote><ul><li>a</li></ul><ol><li>b</li></ol></blockquote>'],
            ['> > - a\n> - b', '<blockquote><blockquote><ul><li>a</li><li>b</li></ul></blockquote></blockquote>'],
            ['> - a\n- b\n\ntext\n\n> - a\n- b',
                '<blockquote><ul><li>a</li><li>b</li></ul></blockquote><p>text</p><blockquote><ul><li>a</li><li>b</li></ul></blockquote>'],
            ['> - a\n~~~\ncode\n~~~\n- b', '<blockquote><ul><li>a</li></ul><pre><code>code </code></pre><ul><li>b</li></ul></blockquote>'],
            ['> - a\n***\n- b', '<blockquote><ul><li>a ***</li><li>b</li></ul></blockquote>'],
            ['> - a\n    - b\n    - c', '<blockquote><ul><li>a</li><li>b</li><li>c</li></ul></blockquote>'],
            ['> Intro\ncont\n    - a', '<blockquote><p>Intro cont - a</p></blockquote>']
        ])('adds the lines to the quote: %j', async (note, html) => {
            await show(note);

            expect(getHtml()).toBe(html);
        });

        it.each([
            '> - a\n\n- b',
            '> - a\n```\ncode\n```\n- b',
            '> - b1\n\n> q\n\n* * *\n\n- b1'
        ])('does not add other blocks: %j', async note => {
            await show(note);

            expect(getHtml()).toBe(toPlainHtml(createSections(note).map(([html]) => html).join('')));
        });

        it('starts a list by default', async () => {
            useStrictLists(false);
            await show('> - a\n- b');

            expect(getHtml()).toBe('<blockquote><ul><li>a</li></ul></blockquote><ul><li>b</li></ul>');
        });
    });

    // The setting only is about the first item of a list.
    describe.each([true, false])('in items (strict: %s)', isStrict => {
        beforeEach(() => useStrictLists(isStrict));

        it.each([
            ['- a\n> b\n> *c*\n- d', '<ul><li>a &gt; b &gt; <em>c</em></li><li>d</li></ul>'],
            ['- a\n>\nb\n- c', '<ul><li>a &gt; b</li><li>c</li></ul>'],
            ['> - a\n> > `b > c`\n> - d', '<blockquote><ul><li>a &gt; <code>b &gt; c</code></li><li>d</li></ul></blockquote>'],
            ['- a\n  > b\n\n  > c', '<ul><li><p>a &gt; b</p><blockquote><p>c</p></blockquote></li></ul>'],
            ['- a\n\n  > b', '<ul><li><p>a</p><blockquote><p>b</p></blockquote></li></ul>']
        ])('shows a quote directly after their text as part of it: %j', async (note, html) => {
            await show(note);

            expect(getHtml()).toBe(html);
        });

        it('shows markers with too little indentation for a nested list as text', async () => {
            await show('- P\n\n-    P\n    - a\n- b', [
                ['<ul><li data-line="0"><p>P</p></li><li data-line="2"><p>P</p></li></ul>', 0, 2],
                ['<pre><code>- a\n</code></pre>', 3, 3],
                ['<ul><li data-line="0">b</li></ul>', 4, 4]
            ]);

            expect(getHtml()).toBe('<ul><li>P</li><li>P - a</li><li>b</li></ul>');
        });

        it('keeps the elements of the items', async () => {
            await show('- a\n> b\n- c');
            const items = preview.container.querySelectorAll('li');
            preview.rerender();
            await wait();

            expect(items).toHaveLength(2);
            expect(getHtml()).toBe('<ul><li>a &gt; b</li><li>c</li></ul>');
        });
    });

    describe('in footnotes', () => {
        const LINK = '<a class="footnote-backref" href="#ref">↩</a>';
        const createReference = (id: string): string => `<sup><a data-footref="${id}" href="#${id}">[1]</a></sup>`;
        const showFootnote = async (body: string, list: string, footnote: string): Promise<void> => {
            const note = `Use[^n].\n\n[^n]: Note\n${body}`;
            const end = note.split('\n').length;
            await show(note, [
                [`<p>Use${createReference('n')}.</p>`, 0, 0],
                ...(list ? [[list, 3, end - 1] as SectionInput] : []),
                [`<section class="footnotes"><ol><li id="n" data-line="${2 - end}">${footnote}</li></ol></section>`, end]
            ]);
        };

        it('shows a list without a blank line as text, and keeps the link back', async () => {
            await showFootnote('    - a\n      - b', '',
                `<p>Note</p><ul><li data-line="-2">a<ul><li data-line="-1">b${LINK}</li></ul></li></ul>`);

            expect(toPlainHtml(find('#n').innerHTML)).toBe('<p>Note - a - b<a>↩</a></p>');
        });

        it.each([
            [true, '<p>Note - a<a>↩</a></p>'],
            [false, '<p>Note</p><ul><li>a</li></ul><a>↩</a>']
        ])('moves items without indentation into the footnote (strict: %s)', async (isStrict, html) => {
            useStrictLists(isStrict);
            await showFootnote('- a\n\n- outside', '<ul><li data-line="0">a</li><li data-line="2">outside</li></ul>',
                `<p>Note${LINK}</p>`);

            expect(toPlainHtml(find('#n').innerHTML)).toBe(html);
            expect(getItem('outside').parentElement?.children).toHaveLength(1);
        });

        it('tells footnotes with the same items apart', async () => {
            useStrictLists(false);
            await show('Use[^a][^b].\n\n[^a]: A\n- same\n[^b]: B\n- same', [
                [`<p>Use${createReference('a')}${createReference('b')}.</p>`, 0, 0],
                ['<ul><li data-line="0">same</li></ul>', 3, 3],
                ['<ul><li data-line="0">same</li></ul>', 5, 5],
                ['<section class="footnotes"><ol><li id="a" data-line="-4"><p>A</p></li>' +
                    '<li id="b" data-line="-2"><p>B</p></li></ol></section>', 6]
            ]);

            expect(['#a', '#b'].map(id => toPlainHtml(find(id).innerHTML)))
                .toEqual(['<p>A</p><ul><li>same</li></ul>', '<p>B</p><ul><li>same</li></ul>']);
        });
    });

    describe('in long and changing notes', () => {
        const LONG_NOTE = 'Intro\n- a\n\nIntro\n- b';

        it('corrects lists which are not in the document, as Obsidian does not process them later', async () => {
            preview.render(LONG_NOTE, createSections(LONG_NOTE));
            [2, 3].forEach(index => preview.hide(index));
            await wait();

            expect(getHtml()).toBe('<p>Intro - a</p><p>Intro - b</p>');
        });

        it('waits until Obsidian has rendered all sections of a paragraph', async () => {
            preview.firstLateSection = 3;
            await show(LONG_NOTE);
            expect(getHtml()).toBe('<p>Intro - a</p>');

            preview.renderRest();
            await wait();
            expect(getHtml()).toBe('<p>Intro - a</p><p>Intro - b</p>');
        });

        it.each([
            // Obsidian renders nothing for these edits, as its own HTML stays the same.
            ['Intro\n- a', 'Intro\n\n- a', '<p>Intro</p><ul><li>a</li></ul>'],
            ['Intro\n\n- a', 'Intro\n- a', '<p>Intro - a</p>'],
            ['> - a\n- b', '> - a\n\n- b', '<blockquote><ul><li>a</li></ul></blockquote><ul><li>b</li></ul>'],
            ['Intro\n- a', 'New\n- a', '<p>New - a</p>'],
            ['Intro\n- a', 'Intro\n- new', '<p>Intro - new</p>'],
            ['Intro\n- a', 'x\n\nIntro\n- a', '<p>x</p><p>Intro - a</p>'],
            ['Intro\n- a\n\nx', 'Intro\n\nx', '<p>Intro</p><p>x</p>']
        ])('follows an edit from %j to %j', async (note, edited, html) => {
            await show(note);
            preview.render(edited, createSections(edited));
            refreshReadingPreviews(preview.app, preview.file);
            await wait(100);

            expect(getHtml()).toBe(html);
        });

        it('has Obsidian measure what an edit has changed', async () => {
            await show('Intro\n- a\n\nend');
            expect(preview.outdatedSections.size).toBe(0);
            preview.render('Intro\n\n- a\n\nend', createSections('Intro\n\n- a\n\nend'));
            refreshReadingPreviews(preview.app, preview.file);
            await wait();

            expect(preview.outdatedSections.size).toBe(2);
        });

        it('keeps what Obsidian renders in the meantime', async () => {
            let finish: () => void = () => undefined;
            renderMock.mockImplementationOnce(async (...args: Parameters<typeof renderMarkdown>) => {
                await new Promise<void>(resolve => { finish = resolve; });
                await renderMarkdown(...args);
            });
            await show('Intro\n- a');
            await show('Intro\n\n- b');
            finish();
            await wait();

            expect(getHtml()).toBe('<p>Intro</p><ul><li>b</li></ul>');
        });

        it('gives tasks their lines in the section which shows them', async () => {
            await show('> - a\n- [ ] b\n- [ ] c');

            const position = Array.from(preview.container.querySelectorAll('li'), item => item.dataset.line);
            expect(position).toEqual(['-1', '0', '1']);
        });

        it.each([[[false]], [[true, true]]])('works in previews of other kinds: %j', async options => {
            usePreview(...options);
            await show(LONG_NOTE);

            expect(getHtml()).toBe('<p>Intro - a</p><p>Intro - b</p>');
        });

        it('leaves lists as they are if Obsidian cannot render their text', async () => {
            renderMock.mockRejectedValue(new Error('failed'));
            await show('Intro\n- a');

            expect(getHtml()).toBe('<p>Intro</p><ul><li>a</li></ul>');
        });
    });
});
