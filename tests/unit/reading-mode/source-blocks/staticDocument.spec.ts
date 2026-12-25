import { App, MarkdownPostProcessorContext, MarkdownRenderer, resolveSubpath, TFile } from 'obsidian';

import { processReadingMode } from '../../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';
import { createSections, renderMarkdown } from '../fakeMarkdown';
import { createApp, parseHtml } from '../fakePreview';

const TABLE = 'A    B\n---  ---\n1    2';
const SOURCE = `text\n\n${TABLE}`;

describe('tables in embeds and printed notes', () => {
    const renderMock = MarkdownRenderer.render as jest.Mock;
    const original = renderMock.getMockImplementation();

    beforeEach(() => {
        renderMock.mockImplementation((_app: App, markdown: string, target: HTMLElement) => {
            target.append(...parseHtml(markdown.replace(/^text$/m, '<p>text</p>')));
            return Promise.resolve();
        });
    });

    afterEach(() => {
        renderMock.mockImplementation(original);
        document.body.replaceChildren();
    });

    async function process(
        html: string, className: string, source = SOURCE, link = '',
        root: HTMLElement = document.body
    ): Promise<HTMLElement> {
        const element = document.createElement('div');
        element.className = 'markdown-preview-view markdown-rendered';
        element.append(...parseHtml(html));
        const parent = document.createElement('div');
        parent.className = className;
        parent.setAttribute('src', link);
        parent.append(element);
        root.append(parent);
        const app = {
            ...createApp(),
            metadataCache: { getFirstLinkpathDest: () => null, getCache: () => ({}) },
            vault: {
                getAbstractFileByPath: (path: string) => new TFile(path),
                cachedRead: () => Promise.resolve(source)
            }
        } as unknown as App;
        await processReadingMode(
            element,
            {
                docId: 'document',
                sourcePath: 'note.md',
                frontmatter: null,
                addChild: () => undefined,
                getSectionInfo: () => null
            } as unknown as MarkdownPostProcessorContext,
            createProcessorConfig(normalizeSettings({})),
            app
        );
        return element;
    }

    const describeBlocks = (element: HTMLElement) => Array.from(element.children)
        .map(child => [child.tagName, child.firstElementChild?.tagName]);

    it('renders the tables of an embedded note', async () => {
        const element = await process('<p>text</p><p>A B</p><hr><p>1 2</p>', 'internal-embed');

        expect(describeBlocks(element)).toEqual([['P', undefined], ['TABLE', 'THEAD']]);
        expect(element.querySelector('td')?.textContent).toBe('1');
    });

    it('keeps the name of a printed note, and wraps its blocks like Obsidian', async () => {
        const element = await process(
            '<h1>note</h1><div><p>text</p></div><div><p>A B</p></div><hr><div><p>1 2</p></div>',
            'print'
        );

        expect(describeBlocks(element))
            .toEqual([['H1', undefined], ['DIV', 'P'], ['DIV', 'TABLE']]);
    });

    it('shows only one heading if an embed links to it', async () => {
        const start = SOURCE.length + 2;
        (resolveSubpath as jest.Mock).mockReturnValueOnce({ start: { offset: start }, end: null });
        const element = await process(
            '<h1>Two</h1><p>A B</p><hr><p>7 2</p>',
            'internal-embed',
            `${SOURCE}\n\n<h1>Two</h1>\n\n${TABLE.replace('1', '7')}`,
            'note#Two'
        );

        expect(describeBlocks(element)).toEqual([['H1', undefined], ['TABLE', 'THEAD']]);
        expect(element.querySelector('td')?.textContent).toBe('7');
    });

    it('does not take the heading of an embed in a printed note for a name', async () => {
        const print = document.createElement('div');
        print.className = 'print';
        document.body.append(print);
        const element = await process(
            '<h1>Two</h1><p>A B</p><hr><p>1 2</p>',
            'internal-embed',
            `<h1>Two</h1>\n\n${TABLE}`,
            '',
            print
        );

        expect(describeBlocks(element)).toEqual([['H1', undefined], ['TABLE', 'THEAD']]);
    });

    it('renders definition lists from their source', async () => {
        renderMock.mockImplementation((_app: App, markdown: string, target: HTMLElement) => {
            const html = markdown.replace(/^- /, '').split(/\n\n\s*/)
                .map(block => block.startsWith('<') ? block : `<p>${block}</p>`).join('');
            target.append(...parseHtml(markdown.startsWith('- ') ? `<ul><li>${html}</li></ul>` : html));
            return Promise.resolve();
        });
        const element = await process(
            '<div><p>text</p></div><div><p>Term<br>\n:   one</p></div><div><pre><code>two</code></pre></div>' +
                '<div><p>end</p></div>',
            'print',
            'text\n\nTerm\n:   one\n\n    two\n\nend\n\nOther\n: *only*'
        );

        expect(describeBlocks(element))
            .toEqual([['DIV', 'P'], ['DIV', 'DL'], ['DIV', 'P'], ['DIV', 'DL']]);
        expect(element.querySelector('dt')?.textContent).toBe('Term');
        const [first, second] = Array.from(element.querySelectorAll('dd'));
        expect(first.textContent).toContain('two');
        expect(second.innerHTML).toBe('*only*');
        expect(element.querySelector('pre')).toBeNull();
    });

    it.each(['a\nb\n:   x', 'a\nb\n:   x\n\nTerm\n:   y'])(
        'leaves text alone which Pandoc does not take for a definition: %j', async source => {
            renderMock.mockImplementation(renderMarkdown);
            const element = await process(
                createSections(source).map(([html]) => `<div>${html}</div>`).join(''), 'print', source);

            expect(element.querySelector('p')?.innerHTML).toBe('a<br>\nb<br>\n:   x');
            expect(element.querySelectorAll('dl')).toHaveLength(source.includes('Term') ? 1 : 0);
        });

    it('renders ordered lists from their source, and no other ones', async () => {
        renderMock.mockImplementation(renderMarkdown);
        const text = 'x\n    a. y\n\n- a\n\n  b. x\n\n(@a) x\n    - y\n\n#. a\n#. b\n\n#. c (@a)';
        const html = createSections(text).map(([section]) => section).join('');
        const element = await process(html, 'print', text);

        expect(Array.from(element.children, ({ innerHTML }) =>
            innerHTML.replace(/<span [^>]*><\/span>| [a-z-]+="[^"]*"/g, ''))).toEqual([
            '<p>x<br>\na. y</p>',
            '<ul><li><p>a</p><p>b. x</p></li></ul>',
            '<ol><li>x<ul><li>y</li></ul></li></ol>',
            '<ol><li>a</li><li>b</li></ol>',
            '<ol><li>c <span>(1)</span></li></ol>'
        ]);
    });

    it('does not guess which part of a note is shown elsewhere', async () => {
        const html = '<p>A B</p><hr><p>1 2</p>';
        const element = await process(html, 'custom-view');

        expect(element.innerHTML).toBe(html);
    });

    it('does not render a note without tables again', async () => {
        renderMock.mockClear();
        const element = await process('<p>a--b</p>', 'internal-embed', 'a--b');

        expect(element.querySelector('.pem-smart-dash')).not.toBeNull();
        expect(renderMock).not.toHaveBeenCalled();
    });
});
