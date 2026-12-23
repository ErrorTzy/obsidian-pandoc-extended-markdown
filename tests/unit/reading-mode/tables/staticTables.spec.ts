import { App, MarkdownPostProcessorContext, MarkdownRenderer, resolveSubpath } from 'obsidian';

import { processReadingMode } from '../../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../../src/shared/types/processorConfig';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';
import { createApp, parseHtml } from './fakePreview';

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
                getAbstractFileByPath: (path: string) => ({ path }),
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
            createProcessorConfig({}, normalizeSettings({})),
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
