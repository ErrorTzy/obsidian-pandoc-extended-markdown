import { describe, expect, it } from '@jest/globals';

import { paginateDocxPreview } from '../../../src/pandoc/gui/obsidian/renderers/docxPagination';

const PAGE_SIZE = {
    widthPx: 800,
    heightPx: 1000,
    marginsPx: { top: 80, right: 70, bottom: 60, left: 50 }
};
/** As docx-preview writes it: 0.75 points are one pixel. */
const PAGE_STYLE = 'width: 600pt; min-height: 750pt; padding: 60pt 52.5pt 45pt 37.5pt';

describe('paginateDocxPreview', () => {
    it('shows a section between the margins of its page', () => {
        const { body, sections: [section] } = createDocxPreview([{ height: 1000 }]);

        expect(paginateDocxPreview(body)).toEqual([{
            pageSize: PAGE_SIZE,
            content: { left: 50, top: 80, width: 680, height: 860 },
            source: { left: 50, top: 80 }
        }]);
        expect(section.style.width).toBe('800px');
        expect(section.style.padding).toBe('80px 70px 60px 50px');
        expect(section.style.minHeight).toBe('1000px');
    });

    it('shows the next part of a long section on each page', () => {
        const { body } = createDocxPreview([{ height: 2000 }]);

        const pages = paginateDocxPreview(body);

        expect(pages.map(({ source }) => source)).toEqual([
            { left: 50, top: 80 },
            { left: 50, top: 940 },
            { left: 50, top: 1800 }
        ]);
        expect(pages.map(({ content }) => content.height)).toEqual([860, 860, 140]);
    });

    it('keeps one copy of a section, however many pages it has', () => {
        const { body, sections } = createDocxPreview([{ height: 20000 }]);

        expect(paginateDocxPreview(body).length).toBeGreaterThan(20);
        expect(Array.from(body.querySelectorAll('section'))).toEqual(sections);
        expect(body.querySelectorAll('*')).toHaveLength(1);
        expect(sections[0].style.minHeight).toBe('20000px');
        expect(sections[0].style.transform).toBe('');
    });

    it('finds each section where it is in the document, with the page of its own', () => {
        const { body } = createDocxPreview([
            { height: 1000, top: 8, left: 8 },
            { height: 1500, top: 1008, left: 8, style: 'width: 750pt; min-height: 600pt; padding: 30pt' }
        ]);

        const pages = paginateDocxPreview(body);

        expect(pages.map(({ source }) => source)).toEqual([
            { left: 58, top: 88 },
            { left: 48, top: 1048 },
            { left: 48, top: 1768 }
        ]);
        expect(pages.map(({ pageSize }) => [pageSize.widthPx, pageSize.heightPx])).toEqual([
            [800, 1000],
            [1000, 800],
            [1000, 800]
        ]);
        expect(pages[2].content).toEqual({ left: 40, top: 40, width: 920, height: 700 });
    });

    it('gives a section without a page size the page of Pandoc', () => {
        const { body, sections: [section] } = createDocxPreview([{ height: 100, style: '' }]);

        const [page] = paginateDocxPreview(body);

        expect(page.pageSize).toMatchObject({ widthPx: 816, heightPx: 1056 });
        expect(page.content).toEqual({ left: 96, top: 96, width: 624, height: 864 });
        expect(section.style.width).toBe('816px');
        expect(section.style.padding).toBe('96px');
    });
});

interface FakeSection {
    height: number;
    top?: number;
    left?: number;
    style?: string;
}

/** The body of the frame after docx-preview, which makes a section for each part of the file. */
function createDocxPreview(parts: FakeSection[]) {
    const body = document.createElement('body');
    const sections = parts.map(({ height, top = 0, left = 0, style = PAGE_STYLE }) => {
        const section = body.appendChild(document.createElement('section'));
        section.className = 'pem-pandoc-docx';
        section.setAttribute('style', style);
        Object.defineProperty(section, 'scrollHeight', { value: height });
        section.getBoundingClientRect = () => ({ top, left }) as DOMRect;
        return section;
    });

    return { body, sections };
}
