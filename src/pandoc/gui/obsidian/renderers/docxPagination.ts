import { DEFAULT_DOCX_PAGE_SIZE, pageSizeAt } from './pageSizes';
import type { PreviewPageSize } from './pageSizes';

const MAX_TEXT_LINE_BOX_HEIGHT = 120;
const ATOMIC_PREVIEW_LOCAL_NAMES = new Set([
    'canvas', 'embed', 'frame', 'iframe', 'image', 'img', 'object', 'pre', 'svg', 'table', 'video'
]);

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

/** Something which should not be cut, like a line of text. */
interface PreviewPaginationBox {
    top: number;
    bottom: number;
}

/** The part of a section which one page shows. */
interface PreviewPageSlice {
    start: number;
    height: number;
}

/** This and its helpers are repeated in odtFrameSource.ts, whose script cannot import anything. */
export function calculateNaturalPageSlices(
    options: {
        flowStart: number;
        flowEnd: number;
        pageHeight: number;
        unbreakableBoxes?: PreviewPaginationBox[];
    }
): PreviewPageSlice[] {
    const flowStart = Math.max(0, options.flowStart);
    const flowEnd = Math.max(flowStart, options.flowEnd);
    const pageHeight = Math.max(1, options.pageHeight);
    const boxes = normalizePaginationBoxes(options.unbreakableBoxes ?? [], flowStart, flowEnd);
    const slices: PreviewPageSlice[] = [];
    let current = flowStart;

    while (current < flowEnd - 0.5 && slices.length < 1000) {
        const target = Math.min(current + pageHeight, flowEnd);
        const boundary = target >= flowEnd - 0.5 ?
            target :
            naturalPageBoundary(current, target, pageHeight, boxes);
        const next = boundary > current + 0.5 ? boundary : target;
        slices.push({
            start: current,
            height: Math.max(1, Math.min(pageHeight, next - current))
        });
        current = next;
    }

    return slices.length > 0 ? slices : [{ start: flowStart, height: pageHeight }];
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

function collectUnbreakableBoxes(root: HTMLElement): PreviewPaginationBox[] {
    const rootRect = root.getBoundingClientRect();
    return [
        ...collectTextLineBoxes(root, rootRect),
        ...collectAtomicElementBoxes(root, rootRect)
    ];
}

function collectTextLineBoxes(root: HTMLElement, rootRect: DOMRect): PreviewPaginationBox[] {
    const boxes: PreviewPaginationBox[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();

    while (node) {
        if (node.textContent?.trim()) {
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of Array.from(range.getClientRects())) {
                if (rect.height > MAX_TEXT_LINE_BOX_HEIGHT) continue;
                addRectBox(boxes, rect, rootRect);
            }
            range.detach();
        }
        node = walker.nextNode();
    }

    return boxes;
}

function collectAtomicElementBoxes(root: HTMLElement, rootRect: DOMRect): PreviewPaginationBox[] {
    return Array.from(root.querySelectorAll<HTMLElement>('*'))
        .filter(isAtomicPreviewElement)
        .flatMap(element => Array.from(element.getClientRects()))
        .reduce<PreviewPaginationBox[]>((boxes, rect) => {
            addRectBox(boxes, rect, rootRect);
            return boxes;
        }, []);
}

function isAtomicPreviewElement(element: HTMLElement): boolean {
    const localName = element.localName.toLowerCase().split(':').pop() ?? '';
    return ATOMIC_PREVIEW_LOCAL_NAMES.has(localName);
}

function addRectBox(boxes: PreviewPaginationBox[], rect: DOMRect, rootRect: DOMRect): void {
    if (rect.height <= 0.5 || rect.width <= 0.5) return;
    boxes.push({
        top: rect.top - rootRect.top,
        bottom: rect.bottom - rootRect.top
    });
}

function normalizePaginationBoxes(
    boxes: PreviewPaginationBox[],
    flowStart: number,
    flowEnd: number
): PreviewPaginationBox[] {
    return boxes
        .map(box => ({
            top: Math.max(flowStart, box.top),
            bottom: Math.min(flowEnd, box.bottom)
        }))
        .filter(box => box.bottom > box.top + 0.5)
        .sort((first, second) => first.top - second.top || first.bottom - second.bottom);
}

function naturalPageBoundary(
    start: number,
    target: number,
    pageHeight: number,
    boxes: PreviewPaginationBox[]
): number {
    let boundary = target;

    for (let attempts = 0; attempts < boxes.length; attempts += 1) {
        const crossing = boxes.find(box =>
            box.bottom - box.top <= pageHeight - 0.5 &&
            box.top > start + 0.5 &&
            box.top < boundary - 0.5 &&
            box.bottom > boundary + 0.5
        );
        if (!crossing) return boundary;
        boundary = crossing.top;
    }

    return boundary;
}
