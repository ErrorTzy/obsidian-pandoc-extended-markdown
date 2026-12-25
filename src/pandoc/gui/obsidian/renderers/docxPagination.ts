import { DEFAULT_DOCX_PAGE_SIZE, pageSizeAt } from './pageSizes';
import { calculateNaturalPageSlices, collectUnbreakableBoxes } from './shared/pageSlices';
import type { PreviewPageSize } from './pageSizes';

export interface DocxPreviewPage {
    element: HTMLElement;
    pageSize: PreviewPageSize;
}

interface PageContentRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

/**
 * Cuts the long sections which docx-preview makes into pages. The lines are measured in CSS pixels, so the
 * preview must not be scaled yet.
 */
export function paginateDocxPreview(preview: HTMLElement, pageSizes: PreviewPageSize[]): DocxPreviewPage[] {
    return Array.from(preview.querySelectorAll<HTMLElement>('section.pem-pandoc-docx'))
        .flatMap((section, index) =>
            paginateDocxSection(section, pageSizeAt(pageSizes, index, DEFAULT_DOCX_PAGE_SIZE)));
}

/** Each page shows its part of a whole copy of the section. */
function paginateDocxSection(section: HTMLElement, pageSize: PreviewPageSize): DocxPreviewPage[] {
    applyDocxPageSize(section, pageSize, true);
    const contentRect = docxContentRect(pageSize);
    const renderedHeight = Math.max(pageSize.heightPx, section.scrollHeight, section.offsetHeight);
    const slices = calculateNaturalPageSlices({
        flowStart: contentRect.top,
        flowEnd: docxFlowEnd(renderedHeight, pageSize, contentRect),
        pageHeight: contentRect.height,
        unbreakableBoxes: collectUnbreakableBoxes(section)
    });
    const parent = section.parentElement!;
    const anchor = section.nextSibling;

    return slices.map((slice, sliceIndex) => {
        const copy = sliceIndex === 0 ? section : section.cloneNode(true) as HTMLElement;
        const shell = createDocxPageShell(pageSize);
        const fragment = document.createElement('div');
        fragment.className = 'pem-pandoc-docx-page-fragment';
        const viewport = createDocxPageViewport(contentRect, slice.height);

        applyDocxPageSize(fragment, pageSize, false);
        copy.style.minHeight = `${renderedHeight}px`;
        copy.style.transform = `translate(-${Math.floor(contentRect.left)}px, -${Math.floor(slice.start)}px)`;
        parent.insertBefore(shell, anchor);
        viewport.appendChild(copy);
        fragment.appendChild(viewport);
        shell.appendChild(fragment);
        return { element: shell, pageSize };
    });
}

function createDocxPageShell(pageSize: PreviewPageSize): HTMLElement {
    const shell = document.createElement('div');
    shell.className = 'pem-pandoc-docx-page-shell';
    shell.style.width = `${pageSize.widthPx}px`;
    shell.style.height = `${pageSize.heightPx}px`;
    return shell;
}

function createDocxPageViewport(contentRect: PageContentRect, height: number): HTMLElement {
    const viewport = document.createElement('div');
    viewport.className = 'pem-pandoc-docx-page-viewport';
    viewport.style.left = `${contentRect.left}px`;
    viewport.style.top = `${contentRect.top}px`;
    viewport.style.width = `${contentRect.width}px`;
    viewport.style.height = `${height}px`;
    return viewport;
}

function applyDocxPageSize(
    page: HTMLElement,
    pageSize: PreviewPageSize,
    includeMargins: boolean
): void {
    page.style.width = `${pageSize.widthPx}px`;
    page.style.minHeight = `${pageSize.heightPx}px`;
    page.style.aspectRatio = `${pageSize.widthPx} / ${pageSize.heightPx}`;
    if (!includeMargins) return;

    const margins = pageSize.marginsPx ?? DEFAULT_DOCX_PAGE_SIZE.marginsPx;
    if (!margins) return;

    page.style.paddingTop = `${margins.top}px`;
    page.style.paddingRight = `${margins.right}px`;
    page.style.paddingBottom = `${margins.bottom}px`;
    page.style.paddingLeft = `${margins.left}px`;
}

function docxContentRect(pageSize: PreviewPageSize): PageContentRect {
    const margins = pageSize.marginsPx ?? DEFAULT_DOCX_PAGE_SIZE.marginsPx ?? {
        top: 0,
        right: 0,
        bottom: 0,
        left: 0
    };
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
    contentRect: PageContentRect
): number {
    const bottomMargin = Math.max(0, pageSize.heightPx - contentRect.top - contentRect.height);
    return Math.max(contentRect.top + contentRect.height, renderedHeight - bottomMargin);
}
