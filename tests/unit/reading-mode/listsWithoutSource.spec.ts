import { MarkdownPostProcessorContext } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { ProcessorConfig, createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';
import { createApp } from './fakePreview';

const PATH = 'note.md';

/** Such an element is, for example, a callout in the editor or the text of a hover popover. */
describe('lists in an element without a source', () => {
    const process = async (
        element: HTMLElement,
        settings: Partial<PandocExtendedMarkdownSettings> = {}
    ): Promise<void> => {
        const config: ProcessorConfig = createProcessorConfig(settings);
        const context = { sourcePath: PATH, getSectionInfo: () => null } as unknown as MarkdownPostProcessorContext;
        await processReadingMode(element, context, config, createApp());
    };
    const render = async (
        html: string,
        settings?: Partial<PandocExtendedMarkdownSettings>
    ): Promise<HTMLElement> => {
        const element = document.createElement('div');
        element.innerHTML = html;
        await process(element, settings);
        return element;
    };
    /** Get the HTML without classes and data, as they do not tell how the text was read. */
    const show = async (html: string, settings?: Partial<PandocExtendedMarkdownSettings>): Promise<string> => {
        const element = await render(html, settings);
        element.querySelectorAll('*').forEach(child => Array.from(child.attributes)
            .filter(({ name }) => name === 'class' || name === 'id' || name.startsWith('data-'))
            .forEach(({ name }) => child.removeAttribute(name)));
        element.querySelectorAll('span').forEach(span => span.replaceWith(...Array.from(span.childNodes)));
        return element.innerHTML.replace(/\n/g, ' ');
    };

    afterEach(() => pluginStateManager.clearAllStates());

    it.each([
        ['A.  x<br>B.  y', '<ol type="A"><li>x</li><li>y</li></ol>'],
        ['ii) x<br>iii) y', '<ol type="i" start="2"><li>x</li><li>y</li></ol>'],
        ['(b) x', '<ol type="a" start="2"><li>x</li></ol>'],
        ['#. x<br>#. y', '<ol><li>x</li><li>y</li></ol>'],
        ['@a. x<br>@b. y', '<ol type="1"><li>x</li><li>y</li></ol>'],
        ['(1) x<br>text', '<ol type="1"><li>x<br>text</li></ol>'],
        // As in `A. Smith`, a second space is missing.
        ['A. x', '<p>A. x</p>'],
        // An escaped marker is text.
        ['<span class="pem-escaped-text">(</span>a) x', '<p>(a) x</p>'],
        // Obsidian knows this list itself.
        ['1. x', '<p>1. x</p>']
    ])('shows %s', async (text, expected) => {
        expect(await show(`<p>${text}</p>`)).toBe(expected);
    });

    it('keeps text before a list', async () => {
        const html = '<p>Intro<br>(a) x</p>';

        expect(await show(html)).toBe('<p>Intro</p><ol type="a"><li>x</li></ol>');
        expect(await show(html, { enableListsWithoutPrecedingBlankline: false })).toBe('<p>Intro<br>(a) x</p>');
    });

    it('joins the items of paragraphs next to each other', async () => {
        expect(await show('<p>(a) x</p><p>(b) y</p><p>text</p>'))
            .toBe('<ol type="a"><li><p>x</p></li><li><p>y</p></li></ol><p>text</p>');
    });

    it('finds the lists in an item before the blocks in it', async () => {
        expect(await show('<ul><li>(a) x<ul><li>y</li></ul></li><li>text</li><li><p>(a) z</p></li></ul>')).toBe(
            '<ul><li><ol type="a"><li>x</li></ol><ul><li>y</li></ul></li><li>text</li>' +
            '<li><ol type="a"><li>z</li></ol></li></ul>'
        );
    });

    it('keeps the elements which Obsidian rendered', async () => {
        const element = document.createElement('div');
        element.innerHTML = '<p>(a) an <em>x</em><br>(b) <img src="y.png"> <a href="z">z</a><br>Term<br>: <code>d</code></p>';
        const children = Array.from(element.querySelectorAll('em, img, a, code'));

        await process(element);

        const list = element.querySelector('ol');
        expect(children.slice(0, 3).every(child => list?.contains(child))).toBe(true);
        expect(element.contains(children[3])).toBe(true);
    });

    it('shows tasks with a checkbox', async () => {
        const item = (await render('<p>(a) [x] a <em>b</em></p>')).querySelector('ol > li');

        expect(item?.querySelector('input')?.checked).toBe(true);
        expect(item?.querySelector('label')?.textContent).toBe('a b');
    });

    it.each([
        ['<p><em>Term</em><br>: a <b>b</b><br>c<br>: d</p>',
            '<dl><dt><em>Term</em></dt><dd>a <b>b</b><br>c</dd><dd>d</dd></dl>'],
        ['<p>Term</p><p>: a</p><p>text</p>', '<dl><dt>Term</dt><dd><p>a</p></dd></dl><p>text</p>'],
        ['<p>Term<br>: (a) x</p>', '<dl><dt>Term</dt><dd><ol type="a"><li>x</li></ol></dd></dl>']
    ])('shows the definition list of %s', async (html, expected) => {
        expect(await show(html)).toBe(expected);
    });

    it.each([
        [{ enableFancyLists: false }, '<p>(a) x</p>'],
        [{ enableHashAutoNumber: false }, '<p>#. x</p>'],
        [{ enableExampleLists: false }, '<p>(@a) x</p>'],
        [{ enableDefinitionLists: false }, '<p>Term<br>: x</p>']
    ] as [Partial<PandocExtendedMarkdownSettings>, string][])('shows no lists which are off: %j', async (settings, html) => {
        expect(await show(html, settings)).toBe(html);
    });

    it('leaves embedded notes to their own processing', async () => {
        const html = '<div class="internal-embed"><p>(a) x</p></div>';

        expect((await render(html)).innerHTML).toBe(html);
    });

    it('does not change its lists again', async () => {
        const element = await render('<p>(a) x<br>(b) (@a) y</p><p>Term</p><p>: (c) z</p>');
        const { innerHTML } = element;

        await process(element);

        expect(element.innerHTML).toBe(innerHTML);
    });

    describe('with examples', () => {
        const texts = (element: HTMLElement): (string | null)[] =>
            Array.from(element.querySelectorAll('li, p'), child => child.textContent);

        it('counts them over the elements of a note', async () => {
            const first = (await render('<p>(@a) x<br>(@) y</p>')).querySelectorAll('li');
            const second = (await render('<p>(@b) z (@a)</p>')).querySelector('li');

            expect(Array.from(first, item => item.dataset.exampleNumber)).toEqual(['1', '2']);
            expect(second?.dataset.exampleNumber).toBe('3');
            expect(second?.textContent).toBe('z (1)');
        });

        it.each([
            ['<p>Text (@a) and (@b)</p>', 'Text (1) and (@b)'],
            ['<p>A.  <b>x</b> (@a) and {::P(#a)}</p>', 'x (1) and (P1)'],
            ['<p>{::P(#a)}: (@a), {::P(#a)}</p>', '(P1): (1), (P1)'],
            ['<p>#. x (@a)</p>', 'x (1)']
        ])('refers to them in %s', async (html, expected) => {
            await render('<p>(@a) x</p>');
            const element = await render(`${html}<p>{::P(#a)} label</p>`, { enableCustomLabelLists: true });

            expect(texts(element)[0]).toBe(expected);
        });
    });

    it('does not read the text of deeply nested lists again for each level', async () => {
        const countReads = async (depth: number): Promise<number> => {
            const element = document.createElement('div');
            element.innerHTML = '<ul><li>(@) x'.repeat(depth);
            const read = jest.spyOn(Node.prototype, 'textContent', 'get');
            await process(element);
            const reads = read.mock.calls.length;
            read.mockRestore();
            return reads;
        };

        // Twice as many levels need about twice as many reads, and not four times.
        expect(await countReads(240) / await countReads(120)).toBeLessThan(3.2);
    });
});
