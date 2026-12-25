import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { odtPageLayout, paginateOdtPreview } from '../../../src/pandoc/gui/obsidian/renderers/odtPagination';

const OFFICE = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
const TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
const LINE_HEIGHT = 20;

/** Pages of 200 px, of which 100 px are between the margins. */
const LAYOUT = odtPageLayout({
    widthPx: 300,
    heightPx: 200,
    marginsPx: { top: 40, right: 20, bottom: 30, left: 10 },
    headerHeightPx: 10,
    footerHeightPx: 20
});

describe('paginateOdtPreview', () => {
    beforeEach(() => {
        jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return new DOMRect(0, 0, 270, Number.parseFloat(this.style.height) || 0);
        });
    });

    afterEach(() => {
        jest.restoreAllMocks();
        document.body.innerHTML = '';
        delete (Range.prototype as Partial<Range>).getClientRects;
    });

    it('puts the margins, the header and the footer around the text', () => {
        expect(LAYOUT).toEqual({
            page: { width: 300, height: 200 },
            content: { left: 10, top: 50, width: 270, height: 100 }
        });
    });

    it('starts the next page above a line which does not fit', () => {
        const canvas = createCanvas(260, { first: 60, crossing: 140 });

        expect(partsOf(paginateOdtPreview(canvas, LAYOUT))).toEqual([
            { height: '90px', transform: 'translate(-10px, -50px)' },
            { height: '100px', transform: 'translate(-10px, -140px)' }
        ]);
    });

    it('has no page which only shows the bottom margin', () => {
        // The long page is never shorter than a page, and ends with the margin.
        expect(paginateOdtPreview(createCanvas(200, { only: 60 }), LAYOUT)).toHaveLength(1);
        expect(paginateOdtPreview(createCanvas(300, { first: 60, last: 220 }), LAYOUT)).toHaveLength(2);
        expect(paginateOdtPreview(createCanvas(200, {}), LAYOUT)).toHaveLength(1);
    });

    it('shows what has no text at the end, such as a rule', () => {
        const canvas = createCanvas(260, { only: 60 });
        const rule = canvas.firstElementChild!.appendChild(document.createElementNS(TEXT, 'text:p'));
        rule.getBoundingClientRect = () => new DOMRect(0, 170, 270, 5);

        expect(paginateOdtPreview(canvas, LAYOUT)).toHaveLength(2);
    });

    it('adds a page for lines which are further down in the copies', () => {
        const pages = paginateOdtPreview(createCanvas(260, { line: 120 }, { line: 160 }), LAYOUT);

        expect(partsOf(pages).map(({ transform }) => transform)).toEqual([
            'translate(-10px, -50px)', 'translate(-10px, -150px)'
        ]);
    });

    it('starts above a line which reaches into the top margin', () => {
        const canvas = createCanvas(200, { early: 45 });

        expect(partsOf(paginateOdtPreview(canvas, LAYOUT))[0].transform).toBe('translate(-10px, -45px)');
    });

    it('does not count the text of styles and metadata', () => {
        const canvas = createCanvas(260, { last: 200 });
        const styles = canvas.appendChild(document.createElementNS(OFFICE, 'office:styles'));
        styles.textContent = 'style';
        mockLines({ last: 200, style: 140 });

        expect(partsOf(paginateOdtPreview(canvas, LAYOUT))[0].height).toBe('100px');
    });

    it('cuts again if the copies wrap differently than the long page', () => {
        const canvas = createCanvas(260, { line: 120 }, { line: 145 });

        const pages = paginateOdtPreview(canvas, LAYOUT);

        expect(partsOf(pages)[0]).toEqual({ height: '95px', transform: 'translate(-10px, -50px)' });
        expect(Array.from(document.querySelectorAll('.odf-page-shell'))).toEqual(pages);
    });

    it('gives up on lines which cannot be shown as a whole', () => {
        const canvas = createCanvas(260, { line: 120 });
        // It is at the end of its page wherever that is cut.
        Range.prototype.getClientRects = () => [new DOMRect(0, 90, 50, LINE_HEIGHT)] as unknown as DOMRectList;

        expect(paginateOdtPreview(canvas, LAYOUT).length).toBeGreaterThan(1);
    });
});

/** `lines` says where each text is on the long page, and `linesOfCopies` where it is in the copies of it. */
function createCanvas(
    height: number,
    lines: Record<string, number>,
    linesOfCopies = lines
): HTMLElement {
    const canvas = document.body.appendChild(document.createElement('div'));
    canvas.id = 'odf-canvas';
    Object.defineProperty(canvas, 'scrollHeight', { value: height });
    const body = canvas.appendChild(document.createElementNS(OFFICE, 'office:text'));
    for (const text of Object.keys(lines)) {
        body.appendChild(document.createElementNS(TEXT, 'text:p')).textContent = text;
    }
    mockLines(lines, linesOfCopies);

    return canvas;
}

/** jsdom has no layout. All elements start at 0. */
function mockLines(lines: Record<string, number>, linesOfCopies = lines): void {
    Range.prototype.getClientRects = function (this: Range) {
        const text = this.startContainer.textContent ?? '';
        const copy = this.startContainer.parentElement?.closest<HTMLElement>('.odf-page-content');
        const offset = Number(/, -(.*)px/.exec(copy?.style.transform ?? '')?.[1] ?? 0);
        const top = (copy ? linesOfCopies : lines)[text] - offset;
        return [new DOMRect(0, top, 50, LINE_HEIGHT)] as unknown as DOMRectList;
    };
}

function partsOf(pages: HTMLElement[]) {
    return pages.map(page => ({
        height: page.querySelector<HTMLElement>('.odf-page-content-viewport')!.style.height,
        transform: page.querySelector<HTMLElement>('.odf-page-content')!.style.transform
    }));
}
