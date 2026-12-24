import type { App } from 'obsidian';

import type { ExtendedPreviewRenderer } from '../../../src/shared/types/obsidian-extended';

import {
    followMovedContent,
    restoreScrollMethods
} from '../../../src/reading-mode/utils/movedContentScroll';
import { moveSectionContent } from '../../../src/reading-mode/utils/sectionContent';

/** Each element is as high as the lines of its text, and each line as this. */
const LINE_HEIGHT = 10;
const VIEW_HEIGHT = 40;

describe('scrolling to content which another section shows', () => {
    const previewEl = document.createElement('div');
    let renderer: Required<Pick<ExtendedPreviewRenderer, 'applyScroll' | 'getScroll'>> & ExtendedPreviewRenderer;
    let highlighted: string[];

    /** Get the lines above an element, and those in it. */
    const measure = (element: Element): { top: number; height: number } => {
        const count = (text: string): number => text.split('/').length - 1;
        const range = document.createRange();
        range.setStart(previewEl, 0);
        range.setEndBefore(element);
        return {
            top: count(range.toString()) * LINE_HEIGHT - previewEl.scrollTop,
            height: count(element.textContent ?? '') * LINE_HEIGHT
        };
    };

    beforeEach(() => {
        jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return (this === previewEl ? { top: 0 } : measure(this)) as DOMRect;
        });
        jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
            return measure(this).height;
        });
        Object.defineProperty(previewEl, 'clientHeight', { configurable: true, value: VIEW_HEIGHT });
        document.body.replaceChildren(previewEl);

        // before / ::: note / a / b with a list / ::: / after, with blank lines between them
        const [before, host, a, b, end, after] = [
            '<p>before/</p>', '<div class="title">Note/</div><div class="content"></div>', '<p>a///</p>',
            '<h2>b/</h2><ul><li data-line="7">c/</li><li data-line="8">d//</li></ul>', '', '<p>after/</p>'
        ].map(html => {
            const section = document.createElement('div');
            section.innerHTML = html;
            return section;
        });
        const content = host.querySelector('.content') as HTMLElement;
        [a, b].forEach(section => moveSectionContent(section, content));
        previewEl.replaceChildren(before, host, a, b, end, after);
        previewEl.scrollTop = 0;
        highlighted = [];
        const lines = [0, 2, 4, 6, 12, 14];
        renderer = {
            previewEl,
            sections: [before, host, a, b, end, after].map((el, index) =>
                ({ el, start: { line: lines[index] }, end: { line: lines[index] } })),
            applyScroll: line => {
                previewEl.scrollTop = line === 0 ? 0 : 100;
                return line < 20;
            },
            getScroll: () => previewEl.scrollTop < 10 ? 0.5 : previewEl.scrollTop < 100 ? 2.9 : null,
            highlightEl: element => highlighted.push(element.textContent ?? '')
        };
    });

    afterEach(() => jest.restoreAllMocks());

    it.each([
        ['another section', 0, 0, []],
        ['a div', 2, 10, []],
        ['a line in the title of a div', 3, 15, []],
        ['text in a div', 4, 20, ['a///']],
        ['a part of that text', 5, 35, ['a///']],
        ['a heading in a div', 6, 50, ['b/']],
        ['a list item in a div', 10, 70, ['d//']],
        ['what is after a div', 14, 100, []]
    ])('goes to %s', (_name, line, expected, marked) => {
        followMovedContent(renderer);
        expect(renderer.applyScroll(line, { highlight: true })).toBe(true);
        expect(previewEl.scrollTop).toBe(expected);
        expect(highlighted).toEqual(marked);
    });

    it('goes nowhere before all sections are measured', () => {
        followMovedContent(renderer);
        expect(renderer.applyScroll(20)).toBe(false);
        expect(previewEl.scrollTop).toBe(100);
    });

    it('puts a line in the middle', () => {
        followMovedContent(renderer);
        renderer.applyScroll(9, { center: true });
        // The item has the lines from 60 to 70, and the view a height of 40.
        expect(previewEl.scrollTop).toBe(45);
    });

    it.each([
        ['another section', 5, 0.5],
        ['a div', 10, 2],
        ['text in a div', 35, 5],
        ['a heading in a div', 50, 6],
        ['a list item in a div', 65, 9.5]
    ])('finds the line of %s', (_name, scrollTop, expected) => {
        followMovedContent(renderer);
        previewEl.scrollTop = scrollTop;
        expect(renderer.getScroll()).toBe(expected);
    });

    it('does not know the line before Obsidian does', () => {
        followMovedContent(renderer);
        previewEl.scrollTop = 200;
        expect(renderer.getScroll()).toBeNull();
    });

    it('leaves the preview to Obsidian when the plugin is disabled', () => {
        const { applyScroll, getScroll } = renderer;
        followMovedContent(renderer);
        followMovedContent(renderer);
        expect(renderer.applyScroll).not.toBe(applyScroll);
        const app = { workspace: { getLeavesOfType: () => [{ view: { previewMode: { renderer } } }] } };
        restoreScrollMethods(app as unknown as App);
        expect(renderer.applyScroll).toBe(applyScroll);
        expect(renderer.getScroll).toBe(getScroll);
    });
});
