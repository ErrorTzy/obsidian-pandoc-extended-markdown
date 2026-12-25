import { App, MarkdownPostProcessorContext, MarkdownRenderer, TFile } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { readDocumentExamples } from '../../../src/reading-mode/features/example-lists/exampleNumbering';
import { refreshExamplePreviews } from '../../../src/reading-mode/features/example-lists/examplePreviews';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { createExampleFragment } from '../../../src/shared/rendering/fragmentExamples';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { renderMarkdown } from './fakeMarkdown';
import { FakePreview, SectionInput, createApp } from './fakePreview';

const join = (...blocks: string[]): string => blocks.join('\n\n');
const wait = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 30));

/** Make a section of each block, which all are paragraphs at first. */
function createSections(text: string): SectionInput[] {
    let line = 0;
    return text.split('\n\n').map((block): SectionInput => {
        const start = line;
        const { length } = block.split('\n');
        line += length + 1;
        return [`<p>${block.split('\n').join('<br>\n')}</p>`, start, start + length - 1];
    });
}

/** Show the text of an element, with the numbers of examples in braces. */
function getText(element: Element): string {
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll<HTMLElement>('li[data-example-number]').forEach(item =>
        item.prepend(`{${item.dataset.exampleNumber}} `));
    return copy.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

describe.each([
    ['an open note', false, false],
    ['an embedded note', true, false],
    ['a card of a canvas', false, true]
])('example numbers in %s', (_name, isEmbedded, isInCanvas) => {
    let preview: FakePreview;

    const show = async (text: string, sections = createSections(text)): Promise<string[]> => {
        preview.render(text, sections);
        refreshExamplePreviews(preview.app);
        await wait();
        return Array.from(preview.container.children, getText);
    };

    beforeEach(() => {
        preview = new FakePreview(true, isEmbedded, isInCanvas);
        document.body.append(preview.container.parentElement as HTMLElement);
    });

    afterEach(() => {
        preview.unload();
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
    });

    it('resolves references to later examples', async () => {
        expect(await show(join('see (@b)', '(@a) x', '(@b) y')))
            .toEqual(['see (2)', '{1} x', '{2} y']);
    });

    it('shows examples without parentheses', async () => {
        expect(await show(join('see @a and (@b)', '@a. x\n@. y', '@b) z')))
            .toEqual(['see 1 and (3)', '{1} x{2} y', '{3} z']);
        expect(await show(join('see @a and (@b)', '@b) z', '@a. x\n@. y')))
            .toEqual(['see 2 and (1)', '{1} z', '{2} x{3} y']);
    });

    it('gives an edited example the same number', async () => {
        await show(join('(@a) x', '(@b) y', '(@c) z', 'see (@b)'));
        expect(await show(join('(@a) x', '(@b) changed', '(@c) z', 'see (@b)')))
            .toEqual(['{1} x', '{2} changed', '{3} z', 'see (2)']);
    });

    it('updates other sections when examples are added and removed', async () => {
        await show(join('(@a) x', '(@) y', 'see (@c)', '(@c) z'));
        expect(await show(join('(@new) n', '(@a) x', '(@) y', 'see (@c)', '(@c) z')))
            .toEqual(['{1} n', '{2} x', '{3} y', 'see (4)', '{4} z']);
        expect(await show(join('(@) y', 'see (@c)', '(@c) z')))
            .toEqual(['{1} y', 'see (2)', '{2} z']);
        expect(preview.outdatedSections.size).toBeGreaterThan(0);
    });

    it('updates references when the label of an example changes', async () => {
        await show(join('see (@b)', 'and (@c)', '(@b) y'));
        expect(await show(join('see (@b)', 'and (@c)', '(@c) y')))
            .toEqual(['see (@b)', 'and (1)', '{1} y']);
        expect(await show(join('see (@b)', 'and (@c)', '(@b) y')))
            .toEqual(['see (1)', 'and (@c)', '{1} y']);
    });

    it('numbers sections in a fenced div and items with more lines', async () => {
        const div = ['::: note', '(@b) y\nmore', '(@c) z', ':::', 'see (@c)'];
        await show(join('(@a) x', ...div));
        expect(await show(join('(@) n', '(@a) x', ...div))).toEqual(
            ['{1} n', '{2} x', expect.stringMatching(/\{3\} y more.*\{4\} z/), '', '', '', 'see (4)']);
    });

    it('keeps text which Pandoc does not read as an example', async () => {
        expect(await show('(@a) x\n    (@b) y')).toEqual(['{1} x (@b) y']);
    });

    it('numbers all examples of a note which is rendered in parts', async () => {
        const blocks = Array.from({ length: 6 }, (_, index) => `(@) item ${index}`);
        const sections = createSections(join(...blocks));
        preview.render(join(...blocks), sections.slice(0, 2));
        pluginStateManager.resetDocumentState(preview.sourcePath);
        expect(await show(join(...blocks), sections.slice(3))).toEqual(
            ['{4} item 3', '{5} item 4', '{6} item 5']);
    });
});

describe('example numbers without sections', () => {
    const config = createProcessorConfig(DEFAULT_SETTINGS);
    const context = (sourcePath: string): MarkdownPostProcessorContext => ({
        sourcePath, docId: '', getSectionInfo: () => null, addChild: () => undefined, frontmatter: null
    });

    const renderMock = MarkdownRenderer.render as jest.Mock;
    const originalRender = renderMock.getMockImplementation();

    afterEach(() => {
        pluginStateManager.clearAllStates();
        renderMock.mockImplementation(originalRender);
        document.body.replaceChildren();
    });

    it('numbers a note in a table cell of the editor by its own source', async () => {
        const examples = readDocumentExamples('(@) x\n\n(@a) y', config);
        const cell = createExampleFragment({ document: examples, own: [] });
        cell.innerHTML = '<span class="internal-embed"><p>see (@a)</p></span>';
        const paragraph = cell.querySelector('p') as HTMLElement;
        await processReadingMode(paragraph, {
            ...context('inner.md'),
            getSectionInfo: () => ({ text: '(@a) x\n\nsee (@a)', lineStart: 2, lineEnd: 2 })
        }, config, createApp());

        expect(paragraph.textContent).toBe('see (1)');
    });

    it('numbers printed notes by their source, apart from the notes in them', async () => {
        const texts: Record<string, string> = {
            'outer.md': '(@a) x\n\n![[inner]]\n\n(@b) y (@a)',
            'inner.md': '(@a) in\n\n(@i) in (@a)'
        };
        const app = {
            vault: {
                getAbstractFileByPath: (path: string) => new TFile(path),
                cachedRead: ({ path }: { path: string }) => Promise.resolve(texts[path])
            }
        };
        document.body.innerHTML = '<div class="print"><div class="markdown-preview-view"></div></div>';
        const outer = document.querySelector('.print > div') as HTMLElement;
        const inner = document.createElement('div');
        inner.className = 'markdown-preview-view';
        renderMock.mockImplementation((_app: App, text: string, target: HTMLElement) => {
            const rendered = renderMarkdown(_app, text, target);
            // Obsidian also renders embedded notes, and processes them on their own.
            Array.from(target.querySelectorAll('p'))
                .filter(({ textContent }) => textContent === '![[inner]]')
                .forEach(({ firstChild }) => {
                    const embed = document.createElement('span');
                    embed.className = 'internal-embed';
                    embed.append(inner);
                    firstChild?.replaceWith(embed);
                });
            return rendered;
        });
        await renderMock(app, texts['outer.md'], outer);
        inner.innerHTML = '<p>(@a) in</p><p>(@i) in (@a)</p>';

        // Another view of the note may have counted examples before.
        pluginStateManager.incrementExampleCounter('outer.md');
        await processReadingMode(outer, context('outer.md'), config, app);
        await processReadingMode(inner, context('inner.md'), config, app);

        expect(getText(outer)).toBe('{1} x{1} in{2} in (1){2} y (1)');
    });
});
