import { TFile } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { FakePreview, SectionInput, createApp, parseHtml } from './tables/fakePreview';

const OUTER = 'start\n\n![[inner]]\n\nend';
const INNER = 'inner\n\n::: a5\n\nin div';
const EMBED = '<p><span class="internal-embed markdown-embed" src="inner"></span></p>';

const wait = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 150));

/** Get the text of the divs in an element, and of the elements outside of them. */
function getTexts(root: Element): { divs: string[]; rest: string } {
    const divs = Array.from(root.querySelectorAll('.pem-fenced-div'), div => div.textContent ?? '');
    const clone = root.cloneNode(true) as Element;
    clone.querySelectorAll('.pem-fenced-div').forEach(div => div.remove());
    const rest = Array.from(clone.querySelectorAll('p:not(:has(p))'), p => p.textContent);
    return { divs, rest: rest.filter(Boolean).join(' ') };
}

afterEach(() => {
    document.body.replaceChildren();
    pluginStateManager.clearAllStates();
});

describe.each([
    ['the reading view', true],
    // Other plugins can have views whose sections cannot be found.
    ['an unknown view', false]
])('an embedded note in %s', (_name, exposesSections) => {
    /** The previews of a note and of one which is embedded in it, which are both in one view. */
    const open = async (outer: SectionInput[], outerText: string, innerText: string): Promise<HTMLElement> => {
        const outerPreview = new FakePreview(exposesSections);
        const innerPreview = new FakePreview(exposesSections, true);
        innerPreview.sourcePath = 'inner.md';
        const files: Record<string, string> = { 'note.md': outerText, 'inner.md': innerText };
        [outerPreview, innerPreview].forEach(({ app }) => Object.assign(app.vault, {
            getAbstractFileByPath: (path: string) => new TFile(path),
            cachedRead: ({ path }: { path: string }) => Promise.resolve(files[path])
        }));
        const view = document.createElement('div');
        view.className = 'markdown-preview-view';
        view.append(outerPreview.container);
        document.body.append(view);
        outerPreview.render(outerText, outer);

        const innerView = document.createElement('div');
        innerView.className = 'markdown-preview-view';
        innerView.append(innerPreview.container);
        view.querySelector('.internal-embed')?.append(innerView);
        innerPreview.render(innerText, innerText.split('\n\n').map((line, index) => [`<p>${line}</p>`, index * 2]));
        await wait();
        return view;
    };

    it('ends its open divs, and leaves the content after it alone', async () => {
        const view = await open([['<p>start</p>', 0], [EMBED, 2], ['<p>end</p>', 4]], OUTER, INNER);

        expect(getTexts(view)).toEqual({ divs: ['A5in div'], rest: 'start inner end' });
    });

    it('can be in a div of the note around it', async () => {
        const view = await open(
            [['<p>::: note</p>', 0], [EMBED, 2], ['<p>:::</p>', 4], ['<p>end</p>', 6]],
            '::: note\n\n![[inner]]\n\n:::\n\nend',
            INNER
        );

        expect(getTexts(view)).toEqual({ divs: ['NoteinnerA5in div', 'A5in div'], rest: 'end' });
    });

    it('does not close a div of the note around it', async () => {
        const view = await open(
            [['<p>::: note</p>', 0], [EMBED, 2], ['<p>more</p>', 4], ['<p>:::</p>', 6], ['<p>end</p>', 8]],
            '::: note\n\n![[inner]]\n\nmore\n\n:::\n\nend',
            'inner\n\n:::\n\nx'
        );

        expect(getTexts(view)).toEqual({ divs: ['Noteinner:::xmore'], rest: 'end' });
    });
});

describe('an embedded note in a printed one', () => {
    const files: Record<string, string> = {};
    const app = createApp();
    Object.assign(app.vault, {
        getAbstractFileByPath: (path: string) => new TFile(path),
        cachedRead: ({ path }: { path: string }) => Promise.resolve(files[path])
    });

    /** Obsidian renders a printed note at once, and then the notes in it, without telling any lines. */
    const print = async (outerHtml: string, outerText: string, innerText: string): Promise<HTMLElement> => {
        Object.assign(files, { 'outer.md': outerText, 'inner.md': innerText });
        const printed = document.createElement('div');
        printed.className = 'print';
        const createView = (html: string): HTMLElement => {
            const view = document.createElement('div');
            view.className = 'markdown-preview-view markdown-rendered';
            view.append(...parseHtml(html));
            return view;
        };
        const process = (view: HTMLElement, sourcePath: string): void => void processReadingMode(
            view,
            { sourcePath, getSectionInfo: () => null, addChild: () => undefined } as never,
            createProcessorConfig(normalizeSettings({})),
            app
        );
        const outer = createView(outerHtml);
        printed.append(outer);
        document.body.append(printed);
        const inner = createView(innerText.split('\n\n').map(line => `<p>${line}</p>`).join(''));
        outer.querySelector('.internal-embed')?.append(inner);
        process(inner, 'inner.md');
        process(outer, 'outer.md');
        await wait();
        return outer;
    };

    it('ends its open divs, and leaves the content after it alone', async () => {
        const view = await print(`<div><p>start</p></div><div>${EMBED}</div><div><p>end</p></div>`, OUTER, INNER);

        expect(getTexts(view)).toEqual({ divs: ['A5in div'], rest: 'start inner end' });
    });

    it('does not change the divs of the note around it', async () => {
        const view = await print(
            `<div><p>::: note</p></div><div>${EMBED}</div><div><p>more</p></div><div><p>:::</p></div><div><p>end</p></div>`,
            '::: note\n\n![[inner]]\n\nmore\n\n:::\n\nend',
            'inner\n\n:::\n\nx'
        );

        expect(getTexts(view)).toEqual({ divs: ['Noteinner:::xmore'], rest: 'end' });
    });

    it('has all of its blocks in its divs', async () => {
        const view = await print(
            '<div><p>::: note</p></div><div><h1>h</h1></div><div><pre><code>c</code></pre></div>' +
                '<div><blockquote><p>q</p></blockquote></div><hr><div><p>:::</p></div><div><p>end</p></div>',
            '::: note\n\n# h\n\n```\nc\n```\n\n> q\n\n***\n\n:::\n\nend',
            ''
        );

        expect(Array.from(view.querySelectorAll('.pem-fenced-div-content > *'), ({ tagName }) => tagName))
            .toEqual(['H1', 'PRE', 'BLOCKQUOTE', 'HR']);
        expect(getTexts(view).rest).toBe('end');
    });

    it('has divs which end in comments, but not in code', async () => {
        const view = await print(
            '<div><p>::: note</p></div><div><pre><code>:::\n%%</code></pre></div><div><p>in</p></div>' +
                '<div><p>一 <b>end</b></p></div><div><p>::: tip</p></div><div><p>x</p></div><div><h1>h</h1></div>',
            '::: note\n\n```\n:::\n%%\n```\n\nin\n\n%%\n:::\n%%\n\n一 **end**\n\n' +
                '::: tip\n\nx\n\n%%\n:::\n%%\n\n# h',
            ''
        );

        expect(getTexts(view)).toEqual({ divs: ['Note:::\n%%in', 'Tipx'], rest: '一 end' });
        expect(view.lastElementChild?.innerHTML).toBe('<h1>h</h1>');
    });

    it('does not continue a div of the same note, which was printed before', async () => {
        await print('<div><p>x</p></div>', 'x', '');
        await print('<div><p>::: note</p></div><div><p>in</p></div>', '::: note\n\nin', '');
        document.body.replaceChildren();
        const view = await print('<div><p>::: note</p></div><div><p>in</p></div>', '::: note\n\nin', '');

        expect(getTexts(view)).toEqual({ divs: ['Notein'], rest: '' });
    });
});
