import { App, MarkdownPostProcessorContext, MarkdownRenderer } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { refreshLabelPreviews } from '../../../src/reading-mode/features/custom-labels/labelPreviews';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { DocumentLabels } from '../../../src/shared/utils/documentLabels';
import { createSections, renderMarkdown } from './fakeMarkdown';
import { FakePreview } from './tables/fakePreview';

const MARKER = 'span.pem-list-marker';
const REFERENCE = 'span.pem-custom-label-reference-processed';
const ITEM = 'pem-custom-label-item';

const config = createProcessorConfig({ strictLineBreaks: false }, DEFAULT_SETTINGS);
const join = (...blocks: string[]): string => blocks.join('\n\n');
const wait = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 30));
const renderMock = MarkdownRenderer.render as jest.Mock;
const originalRender = renderMock.getMockImplementation();
const getText = (element: Element): string => element.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const getTexts = (root: Element, selector: string): string[] =>
    Array.from(root.querySelectorAll(selector), getText);

beforeEach(() => renderMock.mockImplementation(renderMarkdown));

afterEach(() => {
    renderMock.mockImplementation(originalRender);
    document.body.replaceChildren();
    pluginStateManager.clearAllStates();
});

describe('custom label items', () => {
    /** Show what Obsidian rendered, with its source if that is known. */
    const show = (html: string, source?: string): HTMLElement => {
        const element = document.createElement('div');
        element.innerHTML = html;
        const context: MarkdownPostProcessorContext = {
            sourcePath: 'note.md', docId: '', frontmatter: null, addChild: () => undefined,
            getSectionInfo: () => source === undefined ? null : {
                text: source, lineStart: 0, lineEnd: source.split('\n').length - 1
            }
        };
        void processReadingMode(element, context, config);
        return element;
    };

    it.each([
        ['{::P} All humans are mortal.', '(P)'],
        ["{::P'} Modified premise.", "(P')"],
        ['{::X_0} Initial value.', '(X_0)'],
        ['{::(#a)+(#b)} Expression.', '(1+2)'],
        ['   {::P Q} Indented.', '(P Q)']
    ])('shows the marker of "%s"', (source, marker) => {
        const paragraph = show(`<p>${source}</p>`, source).querySelector(`p.${ITEM}`);
        expect(paragraph?.querySelector(`:scope > strong:first-child > ${MARKER}`)?.textContent).toBe(marker);
        expect(getText(paragraph as Element)).toBe(`${marker} ${source.replace(/^.*\} /, '')}`);
    });

    it('keeps the content of items', () => {
        const source = '{::P} has *one* `code` and $x$\n{::Q} [link](a) {::P}';
        const content = '<em>one</em> <code>code</code> and <span class="math">x</span>';
        const element = show(
            `<p dir="auto">{::P} has ${content}<br>\n{::Q} <a href="a">link</a> {::P}</p>`, source);
        const [first, second, ...others] = Array.from(element.children);
        const link = second.querySelector('a');
        expect(others).toEqual([]);
        expect(first.innerHTML).toMatch(/<\/strong>\thas /);
        expect(first.innerHTML.endsWith(content)).toBe(true);
        expect(first.getAttribute('dir')).toBe('auto');
        expect(link?.textContent).toBe('link');
        expect(getTexts(element, REFERENCE)).toEqual(['(P)']);
        expect(getTexts(element, 'p')).toEqual(['(P) has one code and x', '(Q) link (P)']);
    });

    it('ends an item at the next one', () => {
        const source = 'text\n{::P} one\nmore {::Q}\n{::Q} two';
        const element = show(`<p>${source.replace(/\n/g, '<br>\n')}</p>`, source);
        expect(getTexts(element, 'p')).toEqual(['text', '(P) one more (Q)', '(Q) two']);
        expect(getTexts(element, `p.${ITEM}`)).toHaveLength(2);
        expect(element.querySelectorAll('br')).toHaveLength(1);
    });

    it('shows items with strict line breaks', () => {
        const source = '{::P} First.\n{::Q} Second.\n{::R} Third.';
        expect(getTexts(show(`<p>${source}</p>`, source), `p.${ITEM}`))
            .toEqual(['(P) First.', '(Q) Second.', '(R) Third.']);
    });

    it('shows items in lists and tables', () => {
        const source = '- {::P(#a)} *x* `y`\n  {::P(#b)} z\n- w\n\n| a |\n|---|\n| {::P(#c)} v |';
        const element = show(
            '<ul><li data-line="0"><span class="list-bullet"></span>{::P(#a)} <em>x</em> <code>y</code><br>{::P(#b)} z</li><li data-line="2">w</li></ul>' +
            '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>{::P(#c)} v</td></tr></tbody></table>', source);
        expect(getTexts(element, 'li')).toEqual(['(P1) x y(P2) z', 'w']);
        expect(getTexts(element, `li.${ITEM}`)).toHaveLength(1);
        expect(getTexts(element, 'td')).toEqual(['(P3) v']);
        expect(getTexts(element, MARKER)).toHaveLength(3);
    });

    it('shows no items in code and headings, and none which Pandoc does not read', () => {
        const source = '# {::P} x\n\n`{::P}` {::P}\n\n```\n{::P} x\n```\n\n{::} y\n\n{::Q}z';
        const html = '<h1>{::P} x</h1><p><code>{::P}</code> {::P}</p><pre><code>{::P} x</code></pre><p>{::} y</p><p>{::Q}z</p>';
        const element = show(html, source);
        expect(element.innerHTML).toBe(html);
    });

    it('reads labels in elements whose source is not known', () => {
        const element = show('<p>see {::P(#b)} {::P(#c)}</p><p>{::P(#a)} x</p><ul><li>{::P(#b)} y</li></ul>');
        expect(getTexts(element, 'p, li')).toEqual(['see (P2) {::P(#c)}', '(P1) x', '(P2) y']);
    });

    it('uses the latest known labels of the note, as in callouts of the editor', () => {
        pluginStateManager.getDocumentCounters('note.md').labels = DocumentLabels.ofItems(['P(#a)', 'P(#b)']);
        expect(getTexts(show('<p>{::P(#b)} y {::P(#a)} {::P(#c)}</p>'), 'p')).toEqual(['(P2) y (P1) {::P(#c)}']);
    });
});

describe.each([
    ['an open note', false, false],
    ['an embedded note', true, false],
    ['a card of a canvas', false, true]
])('custom labels in %s', (_name, isEmbedded, isInCanvas) => {
    let preview: FakePreview;

    const show = async (text: string, sections = createSections(text)): Promise<string[]> => {
        Object.assign(preview.app.vault, { cachedRead: () => Promise.resolve(text) });
        preview.render(text, sections);
        refreshLabelPreviews(preview.app);
        await wait();
        return Array.from(preview.container.children, getText);
    };

    beforeEach(() => {
        preview = new FakePreview(true, isEmbedded, isInCanvas);
        Object.assign(preview.app.workspace, { getActiveFile: () => ({ path: preview.sourcePath }) });
        document.body.append(preview.container.parentElement as HTMLElement);
    });

    afterEach(() => preview.unload());

    it('resolves references to later items', async () => {
        expect(await show(join('see {::P(#b)}', '{::P(#a)} x', '- {::P(#b)} y')))
            .toEqual(['see (P2)', '(P1) x', '(P2) y']);
    });

    it('updates other sections when items are added, moved, and removed', async () => {
        await show(join('{::P(#a)} x', '- {::P(#b)} y', 'see {::P(#a)} {::P(#b)}'));
        expect(await show(join('{::P(#z)} n', '{::P(#a)} x', '- {::P(#b)} y', 'see {::P(#a)} {::P(#b)}')))
            .toEqual(['(P1) n', '(P2) x', '(P3) y', 'see (P2) (P3)']);
        expect(preview.outdatedSections.size).toBeGreaterThan(0);
        expect(await show(join('- {::P(#b)} y', '{::P(#a)} x', 'see {::P(#a)} {::P(#b)}')))
            .toEqual(['(P1) y', '(P2) x', 'see (P2) (P1)']);
        expect(await show(join('- {::P(#b)} y', 'see {::P(#a)} {::P(#b)}')))
            .toEqual(['(P1) y', 'see {::P(#a)} (P1)']);
        expect(await show(join('- {::P(#b)} y', 'see {::P(#a)} {::P(#b)}', '{::P(#a)} x')))
            .toEqual(['(P1) y', 'see (P2) (P1)', '(P2) x']);
    });

    it('updates the first reference to a new item', async () => {
        await show(join('{::Q} x', 'see {::P(#a)}'));
        expect(await show(join('{::Q} x', 'see {::P(#a)}', '{::P(#a)} y')))
            .toEqual(['(Q) x', 'see (P1)', '(P1) y']);
    });

    it('numbers all items of a note which is rendered in parts', async () => {
        const text = join(...Array.from({ length: 6 }, (_, index) => `{::P(#${index})} item`));
        expect(await show(text, createSections(text).slice(3))).toEqual(['(P4) item', '(P5) item', '(P6) item']);
    });

    it('numbers items in blocks which are rendered from the source', async () => {
        const blocks = [
            '::: note\n{::P(#a)} x\n:::', '> ::: tip\n> {::P(#b)} y\n> :::',
            'Term\n:   {::P(#c)} *z*\n    {::P(#d)} w', '{::P(#e)} v'
        ];
        const expected = [1, 2, 3, 4, 5].map(number => `(P${number})`);
        await show(join(...blocks));
        expect(getTexts(preview.container, MARKER)).toEqual(expected);
        expect(getTexts(preview.container, 'dd')).toEqual(['(P3) z(P4) w']);
        expect(getTexts(preview.container, `dd > p.${ITEM}`)).toHaveLength(2);
        await show(join('{::P(#n)} n', ...blocks));
        expect(getTexts(preview.container, MARKER)).toEqual([...expected, '(P6)']);
    });
});

describe('custom labels in printed notes', () => {
    it('numbers them by the source', async () => {
        const text = join('see {::P(#b)}', '```\n{::P(#z)} code\n```', '{::P(#a)} `x`', '{::P(#b)} y');
        const app = {
            vault: {
                getAbstractFileByPath: (path: string) => ({ path }),
                cachedRead: () => Promise.resolve(text)
            }
        } as unknown as App;
        document.body.innerHTML = '<div class="print"><div class="markdown-preview-view">' +
            '<div><p>see {::P(#b)}</p></div><div><pre><code>{::P(#z)} code</code></pre></div>' +
            '<div><p>{::P(#a)} <code>x</code></p></div><div><p>{::P(#b)} y</p></div></div></div>';
        const element = document.querySelector('.print > div') as HTMLElement;
        await processReadingMode(element, {
            sourcePath: 'note.md', docId: '', frontmatter: null, addChild: () => undefined, getSectionInfo: () => null
        }, config, app);
        expect(getTexts(element, 'p')).toEqual(['see (P2)', '(P1) x', '(P2) y']);
        expect(getTexts(element, 'pre')).toEqual(['{::P(#z)} code']);
    });
});
