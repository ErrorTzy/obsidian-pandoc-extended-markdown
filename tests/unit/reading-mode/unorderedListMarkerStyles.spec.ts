import { App, MarkdownPostProcessorContext, MarkdownRenderer, TFile } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import {
    processFragmentMarkers,
    refreshListMarkerPreviews
} from '../../../src/reading-mode/features/unordered-lists/markerPreviews';
import { processReadingMode } from '../../../src/reading-mode/processor';
import { applyMarkersOfSection } from '../../../src/reading-mode/features/unordered-lists/markerClasses';
import { ProcessorConfig, createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { SectionInfo } from '../../../src/shared/types/obsidian-extended';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { createSections, renderMarkdown } from './fakeMarkdown';
import { FakePreview, SectionInput, createApp } from './tables/fakePreview';

/** Show the items of unordered lists with the markers of their styles, or `?` without one. */
function getMarkers(root: Element): string {
    const markers = { dash: '-', plus: '+', star: '*' };
    return Array.from(root.querySelectorAll('ul > li'), item => {
        const marker = Object.entries(markers).find(([name]) =>
            item.classList.contains(`pem-unordered-list-marker-${name}`))?.[1] ?? '?';
        return `${marker}${item.textContent?.trim().charAt(0) ?? ''}`;
    }).join(' ');
}

const item = (line: number, content: string): string => `<li data-line="${line}">${content}</li>`;
const list = (...items: string[]): string => `<ul>${items.join('')}</ul>`;

describe('unordered list marker reading mode styles', () => {
    const createSection = (text: string, lineStart = 0): SectionInfo =>
        ({ text, lineStart, lineEnd: text.split('\n').length - 1 });
    const createContext = (text: string): MarkdownPostProcessorContext => ({
        sourcePath: 'test.md',
        docId: 'test',
        frontmatter: null,
        addChild: jest.fn(),
        getSectionInfo: () => createSection(text)
    } as unknown as MarkdownPostProcessorContext);

    it('maps source unordered markers to rendered list item classes', () => {
        const element = document.createElement('div');
        element.innerHTML = `
            <ul>
                <li>dash</li>
                <li>plus</li>
                <li>star</li>
            </ul>
        `;

        applyMarkersOfSection(element, createSection('- dash\n+ plus\n* star'), DEFAULT_SETTINGS);

        const items = Array.from(element.querySelectorAll('li'));

        expect(items[0].classList.contains('pem-unordered-list-marker-dash')).toBe(true);
        expect(items[1].classList.contains('pem-unordered-list-marker-plus')).toBe(true);
        expect(items[2].classList.contains('pem-unordered-list-marker-star')).toBe(true);
    });

    it('does not assign unordered marker classes to ordered list items', () => {
        const element = document.createElement('div');
        element.innerHTML = `
            <ol>
                <li>ordered</li>
            </ol>
            <ul>
                <li>dash</li>
            </ul>
        `;

        applyMarkersOfSection(element, createSection('1. ordered\n- dash'), DEFAULT_SETTINGS);

        const orderedItem = element.querySelector('ol > li') as HTMLElement;
        const unorderedItem = element.querySelector('ul > li') as HTMLElement;

        expect(orderedItem.classList.contains('pem-unordered-list-marker-dash')).toBe(false);
        expect(unorderedItem.classList.contains('pem-unordered-list-marker-dash')).toBe(true);
    });

    it('skips reading mode marker classes when unordered marker rendering is disabled', () => {
        const element = document.createElement('div');
        element.innerHTML = `
            <ul>
                <li class="pem-unordered-list-marker pem-unordered-list-marker-dash">dash</li>
                <li class="pem-unordered-list-marker pem-unordered-list-marker-plus">plus</li>
                <li class="pem-unordered-list-marker pem-unordered-list-marker-star">star</li>
            </ul>
        `;
        const config = createProcessorConfig({
            enableListsWithoutPrecedingBlankline: true,
            enableUnorderedListMarkerStyles: false
        });

        processReadingMode(
            element,
            createContext('- dash\n+ plus\n* star'),
            config,
            createApp()
        );

        const items = Array.from(element.querySelectorAll('li'));

        expect(items.some(item => item.classList.contains('pem-unordered-list-marker'))).toBe(false);
    });

    const markSection = (text: string, html: string, lineStart: number): string => {
        const element = document.createElement('div');
        element.innerHTML = html;
        applyMarkersOfSection(element, createSection(text, lineStart), DEFAULT_SETTINGS);
        return getMarkers(element);
    };

    // The line of an item is relative to its section, as in Obsidian.
    it.each([
        ['a section after other lists', '- a\n- b\n\ntext\n\n* c\n* d',
            list(item(0, 'c'), item(1, 'd')), 5, '*c *d'],
        ['a list after code', '```\n- x\n```\n\n+ a\n\n  ```\n  - y\n  ```\n\n* b',
            list(item(0, 'a'), item(6, 'b')), 4, '+a *b'],
        ['lists in an ordered list', '- z\n\n1. x\n   - a\n   * b',
            `<ol>${item(0, `x${list(item(1, 'a'))}${list(item(2, 'b'))}`)}</ol>`, 2, '-a *b'],
        ['items which start on the same line', '- z\n\n- 1. + > * a',
            list(item(0, `<ol>${item(0, list(item(0, `<blockquote>${list(item(0, 'a'))}</blockquote>`)))}</ol>`)),
            2, '-a +a *a'],
        ['tasks', '- z\n\n* [x] a\n  + [ ] b', list(item(0, `a${list(item(1, 'b'))}`)), 2, '*a +b'],
        ['a quote with other text', '- z\n\n> * a\n>\n> text\n>\n> + b',
            `<blockquote>${list(item(0, 'a'))}<p>text</p>${list(item(4, 'b'))}</blockquote>`, 2, '*a +b'],
        ['footnotes, which are at the end', '- z[^1]\n\n[^1]: + a\n\n    * b\n\ntext',
            `<section class="footnotes"><ol>${item(-5, `${list(item(-5, 'a'))}${list(item(-3, 'b'))}`)}</ol></section>`,
            7, '+a *b']
    ])('finds the markers of %s', (_name, text, html, lineStart, expected) => {
        expect(markSection(text, html, lineStart)).toBe(expected);
    });

    it('leaves the items of an embedded note to that note', () => {
        const embed = `<span class="internal-embed">${list(item(0, 'x'))}</span>`;
        expect(markSection('- a\n\n* b', list(item(0, `b${embed}`)), 2)).toBe('*b ?x');
    });

    it.each([
        ['all of them', '+ a\n* b', '<li>a</li><li>b</li>', '+a *b'],
        ['those outside of a comment', '+ a\n\n%%\n- x\n%%\n\n* b\n- c', '<li>a</li><li>b</li><li>c</li>', '+a *b -c'],
        ['those with links and other markup', '%% - x %%\n\n%%\n- x\n%%\n\n+ [a](b.c) **d**\n* e',
            '<li><a>a</a> <strong>d</strong></li><li>e</li>', '+a *e'],
        ['one with another text between them', '%%\n- x\n%%\n\n- a\n+ $b$\n* c', '<li>a</li><li>?</li><li>c</li>', '-a +? *c'],
        ['none with another text at the end', '%%\n- x\n%%\n\n+ a\n* $b$\n- $c$', '<li>a</li><li>?</li>', '+a ??']
    ])('finds the items without lines in their source: %s', (_name, text, items, expected) => {
        expect(markSection(text, `<ul>${items}</ul>`, 0)).toBe(expected);
    });

    it('finds the items without lines in footnotes, which are in the order of their references', () => {
        const text = '- x[^a] y[^b]\n\n[^b]: + b\n\n    * c\n\n[^a]: * a\n\n[^c]: - d';
        const note = (...items: string[]): string => `<li><ul><li>${items.join('</li></ul><ul><li>')}</li></ul></li>`;
        expect(markSection(text, `<ul><li>x</li></ul><section class="footnotes"><ol>
            ${note('a')}${note('b', 'c')}${note('other')}</ol></section>`, 0)).toBe('-x *a +b *c ?o');
    });
});

describe('unordered list markers of a preview', () => {
    let preview: FakePreview;

    const render = (text: string, sections: SectionInput[]): string => {
        preview.render(text, sections);
        refreshListMarkerPreviews(preview.app);
        return getMarkers(preview.container);
    };

    beforeEach(() => {
        preview = new FakePreview();
        document.body.append(preview.container.parentElement as HTMLElement);
    });

    afterEach(() => {
        preview.unload();
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
    });

    it('updates lists whose markers are all that has changed', () => {
        const html = list(item(0, 'a'), item(1, 'b'));
        const text: SectionInput = ['<p>text</p>', 3];
        expect(render('- a\n- b\n\ntext', [[html, 0, 1], text])).toBe('-a -b');
        // Obsidian keeps the element of a section with the same HTML.
        const element = preview.container.querySelector('ul');
        expect(render('* a\n* b\n\ntext', [[html, 0, 1], text])).toBe('*a *b');
        expect(render('new\n\n+ a\n+ b', [['<p>new</p>', 0], [html, 2, 3]])).toBe('+a +b');
        expect(preview.container.querySelector('ul')).toBe(element);
    });

    it('keeps the markers of items which start on the line of a definition', async () => {
        const mock = MarkdownRenderer.render as jest.Mock;
        const original = mock.getMockImplementation();
        mock.mockImplementation(renderMarkdown);
        const show = (text: string): string => render(text, createSections(text));
        const source = 'T\n:   * a\n    * b';
        show(`${source}\n\ntext`);
        await new Promise(resolve => window.setTimeout(resolve, 30));
        expect(show(`${source}\n\nnew`)).toBe('*a *b');
        mock.mockImplementation(original);
    });

    it('does not show the styles again after they were disabled', () => {
        const html = list(item(0, 'a'));
        render('- a', [[html, 0]]);
        preview.settings = { enableUnorderedListMarkerStyles: false };
        expect(render('- a\n\n* b', [[html, 0], [list(item(0, 'b')), 2]])).toBe('-a ?b');
        expect(render('+ a\n\n* b', [[html, 0], [list(item(0, 'b')), 2]])).toBe('-a ?b');
    });
});

describe('unordered list markers without lines', () => {
    const config = createProcessorConfig(DEFAULT_SETTINGS);

    it('shows the markers of Markdown which this plugin has rendered', () => {
        const element = document.createElement('div');
        element.innerHTML = '<ul><li>a</li></ul><ol><li><ul><li>b</li></ul></li></ol>';
        const source = '+ a\n\n  ```\n  - x\n  ```\n\n1. * b';
        processFragmentMarkers(element, source, { ...config, enableUnorderedListMarkerStyles: false });
        expect(getMarkers(element)).toBe('?a ?b');
        processFragmentMarkers(element, source, config);
        expect(getMarkers(element)).toBe('+a *b');
    });

    it('shows the markers of a printed note, apart from those of notes in it', async () => {
        const text = '- a\n\n![[inner]]\n\n```\n- x\n```\n\n1. b\n   * c\n   + d';
        const app = {
            vault: {
                getAbstractFileByPath: (path: string) => new TFile(path),
                cachedRead: () => Promise.resolve(text)
            }
        } as unknown as App;
        document.body.innerHTML = `<div class="print"><div class="markdown-preview-view">
            <div><ul><li>a</li></ul></div>
            <div><div class="internal-embed" src="inner"><ul><li>i</li></ul></div></div>
            <div><ol><li>b<ul><li>c</li></ul><ul><li>d</li></ul></li></ol></div></div></div>`;
        const element = document.querySelector('.markdown-preview-view') as HTMLElement;
        await processReadingMode(element, {
            sourcePath: 'note.md', docId: '', getSectionInfo: () => null, addChild: jest.fn(), frontmatter: null
        }, config, app);

        expect(getMarkers(element)).toBe('-a ?i *c +d');
        document.body.replaceChildren();
    });
});
