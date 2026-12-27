import { readDocxPageSize } from './pageSizes';
import { calculateNaturalPageSlices, collectUnbreakableBoxes } from './shared/pageSlices';
import type { PreviewPageMargins, PreviewPageSize } from './pageSizes';
import type { PageSlice } from './shared/pageSlices';

/** A part of a page, measured from the left and the top of the page. */
export interface PageRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

/** One page of a DOCX preview: a part of the one document which docx-preview has made. */
export interface DocxPreviewPage {
    pageSize: PreviewPageSize;
    /** Where the page shows its part of the document, between its margins. */
    content: PageRect;
    /** Where this part begins in the document. */
    source: { left: number; top: number };
}

interface CutSection {
    section: HTMLElement;
    pageSize: PreviewPageSize;
    contentRect: PageRect;
    slices: PageSlice[];
}

const NO_MARGINS: PreviewPageMargins = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Cuts the long sections which docx-preview makes into pages. `container` has them, and nothing of them
 * is copied or moved: a page says which part of the document it shows. The lines are measured in CSS
 * pixels, so the document must not be scaled.
 */
export function paginateDocxPreview(container: HTMLElement): DocxPreviewPage[] {
    const sections = Array.from(container.querySelectorAll<HTMLElement>('section.pem-pandoc-docx'))
        .map(cutDocxSection);

    // Only now, as a section moves down when one above it gets its height.
    return sections.flatMap(({ section, pageSize, contentRect, slices }) => {
        const { left, top } = section.getBoundingClientRect();
        return slices.map(slice => ({
            pageSize,
            content: { ...contentRect, height: slice.height },
            source: { left: left + Math.floor(contentRect.left), top: top + Math.floor(slice.start) }
        }));
    });
}

function cutDocxSection(section: HTMLElement): CutSection {
    const pageSize = readDocxPageSize(section);
    applyDocxPageSize(section, pageSize);
    const contentRect = docxContentRect(pageSize);
    const renderedHeight = Math.max(pageSize.heightPx, section.scrollHeight, section.offsetHeight);
    const slices = calculateNaturalPageSlices({
        flowStart: contentRect.top,
        flowEnd: docxFlowEnd(renderedHeight, pageSize, contentRect),
        pageHeight: contentRect.height,
        unbreakableBoxes: collectUnbreakableBoxes(section)
    });
    // The section is as high as one page until here, and hides the rest.
    section.style.minHeight = `${renderedHeight}px`;

    return { section, pageSize, contentRect, slices };
}

function applyDocxPageSize(section: HTMLElement, pageSize: PreviewPageSize): void {
    const margins = pageSize.marginsPx ?? NO_MARGINS;
    section.style.width = `${pageSize.widthPx}px`;
    section.style.minHeight = `${pageSize.heightPx}px`;
    section.style.aspectRatio = `${pageSize.widthPx} / ${pageSize.heightPx}`;
    section.style.paddingTop = `${margins.top}px`;
    section.style.paddingRight = `${margins.right}px`;
    section.style.paddingBottom = `${margins.bottom}px`;
    section.style.paddingLeft = `${margins.left}px`;
}

function docxContentRect(pageSize: PreviewPageSize): PageRect {
    const margins = pageSize.marginsPx ?? NO_MARGINS;
    const left = clampInset(margins.left, pageSize.widthPx);
    const right = clampInset(margins.right, pageSize.widthPx - left);
    const top = clampInset(margins.top, pageSize.heightPx);
    const bottom = clampInset(margins.bottom, pageSize.heightPx - top);
    return {
        left,
        top,
        width: Math.max(1, pageSize.widthPx - left - right),
        height: Math.max(1, pageSize.heightPx - top - bottom)
    };
}

function clampInset(value: number, available: number): number {
    return Math.max(0, Math.min(value, Math.max(0, available - 1)));
}

function docxFlowEnd(
    renderedHeight: number,
    pageSize: PreviewPageSize,
    contentRect: PageRect
): number {
    const bottomMargin = Math.max(0, pageSize.heightPx - contentRect.top - contentRect.height);
    return Math.max(contentRect.top + contentRect.height, renderedHeight - bottomMargin);
}
