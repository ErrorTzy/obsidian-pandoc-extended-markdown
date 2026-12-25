import { describe, expect, it } from '@jest/globals';

import {
    calculateViewportFitScale,
    calculateNaturalPageSlices,
    paginateDocxPreview
} from '../../../src/pandoc/gui/obsidian/renderers/previewSizing';

describe('calculateViewportFitScale', () => {
    it('uses the smaller width or height scale to avoid viewport overflow', () => {
        expect(calculateViewportFitScale({
            availableWidth: 1000,
            availableHeight: 420,
            contentWidth: 800,
            contentHeight: 1000
        })).toBeCloseTo(0.42);
    });

    it('falls back to natural scale while dimensions are unavailable', () => {
        expect(calculateViewportFitScale({
            availableWidth: 0,
            availableHeight: 420,
            contentWidth: 800,
            contentHeight: 1000
        })).toBe(1);
    });
});

describe('calculateNaturalPageSlices', () => {
    it('moves a line that crosses the page boundary to the next page', () => {
        expect(calculateNaturalPageSlices({
            flowStart: 0,
            flowEnd: 180,
            pageHeight: 100,
            unbreakableBoxes: [{ top: 96, bottom: 116 }]
        })).toEqual([
            { start: 0, height: 96 },
            { start: 96, height: 84 }
        ]);
    });

    it('backs up through earlier boxes until the page break cuts no line', () => {
        expect(calculateNaturalPageSlices({
            flowStart: 0,
            flowEnd: 190,
            pageHeight: 100,
            unbreakableBoxes: [
                { top: 90, bottom: 98 },
                { top: 96, bottom: 116 }
            ]
        })).toEqual([
            { start: 0, height: 90 },
            { start: 90, height: 100 }
        ]);
    });

    it('keeps making progress when an element is taller than a page', () => {
        expect(calculateNaturalPageSlices({
            flowStart: 0,
            flowEnd: 140,
            pageHeight: 100,
            unbreakableBoxes: [{ top: 0, bottom: 120 }]
        })).toEqual([
            { start: 0, height: 100 },
            { start: 100, height: 40 }
        ]);
    });

    it('ignores oversized containers and still honors nested line boxes', () => {
        expect(calculateNaturalPageSlices({
            flowStart: 0,
            flowEnd: 180,
            pageHeight: 100,
            unbreakableBoxes: [
                { top: 0, bottom: 180 },
                { top: 96, bottom: 116 }
            ]
        })).toEqual([
            { start: 0, height: 96 },
            { start: 96, height: 84 }
        ]);
    });
});

describe('paginateDocxPreview', () => {
    it('puts a section into a page which shows it between its margins', () => {
        const { preview, section } = createDocxPreview(1000);

        const pages = paginateDocxPreview(preview, [PAGE_SIZE]);

        const viewport = section.parentElement!;
        const fragment = viewport.parentElement!;
        expect(pages).toEqual([{ element: fragment.parentElement, pageSize: PAGE_SIZE }]);
        expect(pages[0].element.className).toBe('pem-pandoc-docx-page-shell');
        expect(pages[0].element.style.width).toBe('800px');
        expect(pages[0].element.style.height).toBe('1000px');
        expect(fragment.style.padding).toBe('');
        expect(viewport.style.left).toBe('50px');
        expect(viewport.style.top).toBe('80px');
        expect(viewport.style.width).toBe('680px');
        expect(viewport.style.height).toBe('860px');
        expect(section.style.width).toBe('800px');
        expect(section.style.padding).toBe('80px 70px 60px 50px');
        expect(section.style.transform).toBe('translate(-50px, -80px)');
    });

    it('shows the next part of a long section on each page', () => {
        const { preview } = createDocxPreview(2000);

        const pages = paginateDocxPreview(preview, [PAGE_SIZE]);

        expect(pages.map(({ element }) => element.querySelector('section')?.style.transform)).toEqual([
            'translate(-50px, -80px)',
            'translate(-50px, -940px)',
            'translate(-50px, -1800px)'
        ]);
        expect(Array.from(preview.querySelectorAll('.pem-pandoc-docx-page-shell')))
            .toEqual(pages.map(({ element }) => element));
    });
});

const PAGE_SIZE = {
    widthPx: 800,
    heightPx: 1000,
    marginsPx: { top: 80, right: 70, bottom: 60, left: 50 }
};

function createDocxPreview(sectionHeight: number) {
    const preview = document.createElement('div');
    preview.innerHTML = '<div class="pem-pandoc-docx-wrapper"><section class="pem-pandoc-docx"></section></div>';
    const section = preview.querySelector('section')!;
    Object.defineProperty(section, 'scrollHeight', { value: sectionHeight });

    return { preview, section };
}
