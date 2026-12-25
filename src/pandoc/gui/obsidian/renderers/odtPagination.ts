import {
    calculateNaturalPageSlices,
    collectUnbreakableBoxes,
    localNameWithoutPrefix,
    textLineRects
} from './shared/pageSlices';
import type { PreviewPageSize } from './pageSizes';
import type { PageBox, PageSlice } from './shared/pageSlices';

const MAX_REFINEMENTS = 12;
/** They contain the document, and are at least as high as a page. */
const BODY_ELEMENT_NAMES = new Set(['body', 'text']);
/** Text in these elements of an ODT file is not part of what it shows. */
const NON_BODY_ELEMENT_NAMES = new Set([
    'automatic-styles',
    'font-face',
    'font-face-decls',
    'graphic-properties',
    'master-styles',
    'meta',
    'page-layout',
    'page-layout-properties',
    'paragraph-properties',
    'style',
    'styles',
    'tab-stops',
    'text-properties'
]);

export interface OdtPageLayout {
    page: { width: number; height: number };
    /** The part of the page inside the margins, the header, and the footer. */
    content: { left: number; top: number; width: number; height: number };
}

export function odtPageLayout(pageSize: PreviewPageSize): OdtPageLayout {
    const margins = pageSize.marginsPx ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const top = margins.top + (pageSize.headerHeightPx ?? 0);
    const bottom = margins.bottom + (pageSize.footerHeightPx ?? 0);

    return {
        page: { width: pageSize.widthPx, height: pageSize.heightPx },
        content: {
            left: margins.left,
            top,
            width: Math.max(1, pageSize.widthPx - margins.left - margins.right),
            height: Math.max(1, pageSize.heightPx - top - bottom)
        }
    };
}

/** WebODF shows a document as one long page. This cuts it into copies which each show one part. */
export function paginateOdtPreview(canvas: HTMLElement, layout: OdtPageLayout): HTMLElement[] {
    const { page, content } = layout;
    const renderedHeight = Math.max(page.height, canvas.scrollHeight, canvas.offsetHeight, 1);
    const source = canvas.cloneNode(true) as HTMLElement;
    const boxes = collectUnbreakableBoxes(canvas, isBodyText);
    const clippedLines: PageBox[] = [];
    const container = canvas.ownerDocument.createElement('div');
    container.id = 'odf-pages';
    const flowStart = naturalFlowStart(content.top, boxes);
    // Below it, there is only the bottom margin, or the rest of the last page.
    let flowEnd = contentBottom(canvas, canvas.getBoundingClientRect().top);

    canvas.replaceWith(container);
    // The copies can wrap differently than the long page. So look for cut lines, and cut again before them.
    for (let attempt = 0; ; attempt += 1) {
        const slices = calculateNaturalPageSlices({
            flowStart: naturalFlowStart(flowStart, clippedLines),
            flowEnd,
            pageHeight: content.height,
            unbreakableBoxes: [...boxes, ...clippedLines]
        });
        // Below the content there is nothing to hide.
        slices[slices.length - 1].height = content.height;
        const pages = slices.map((slice, index) => createOdtPage(source, slice, index, content.left, renderedHeight));
        container.replaceChildren(...pages);
        if (attempt === MAX_REFINEMENTS) return pages;

        const newClippedLines = collectClippedLines(pages, slices);
        const viewport = pages[0].firstElementChild as HTMLElement;
        const copiesEnd = newClippedLines.length > 0
            ? Math.max(...newClippedLines.map(({ bottom }) => bottom))
            : contentBottom(viewport, viewport.getBoundingClientRect().top - slices[0].start);
        if (newClippedLines.length === 0 && copiesEnd <= flowEnd + 0.5) return pages;

        clippedLines.push(...newClippedLines);
        flowEnd = Math.max(flowEnd, copiesEnd);
    }
}

/** Starts above a line which reaches into the top margin. */
function naturalFlowStart(fallbackStart: number, boxes: PageBox[]): number {
    return boxes.reduce((start, box) =>
        box.top < start - 0.5 && box.bottom > start + 0.5 ? Math.max(0, box.top) : start, fallbackStart);
}

function createOdtPage(
    source: HTMLElement,
    slice: PageSlice,
    index: number,
    contentLeft: number,
    renderedHeight: number
): HTMLElement {
    const { ownerDocument } = source;
    const shell = ownerDocument.createElement('div');
    shell.className = 'odf-page-shell';
    const viewport = ownerDocument.createElement('div');
    viewport.className = 'odf-page-content-viewport';
    viewport.style.height = `${slice.height}px`;

    const copy = source.cloneNode(true) as HTMLElement;
    if (index > 0) copy.removeAttribute('id');
    copy.classList.add('odf-page-content');
    copy.style.minHeight = `${renderedHeight}px`;
    copy.style.transform = `translate(-${contentLeft}px, -${slice.start}px)`;
    viewport.appendChild(copy);
    shell.appendChild(viewport);

    return shell;
}

function collectClippedLines(pages: HTMLElement[], slices: PageSlice[]): PageBox[] {
    return pages.flatMap((page, index) => {
        const viewport = page.firstElementChild as HTMLElement;
        const viewportRect = viewport.getBoundingClientRect();
        const offset = slices[index].start - viewportRect.top;

        return textLineRects(viewport, isBodyText)
            .filter(rect => isClipped(rect, viewportRect))
            .map(rect => ({ top: offset + rect.top, bottom: offset + rect.bottom }));
    });
}

function isClipped(rect: DOMRect, viewportRect: DOMRect): boolean {
    if (rect.width <= 1 || rect.height <= 3) return false;
    if (rect.bottom <= viewportRect.top || rect.top >= viewportRect.bottom) return false;
    return rect.top < viewportRect.top - 0.5 || rect.bottom > viewportRect.bottom + 0.5;
}

/** Where the last text or element of the document ends, measured from `top`. */
function contentBottom(root: HTMLElement, top: number): number {
    const elementRects = Array.from(root.querySelectorAll('*'))
        .filter(element => !BODY_ELEMENT_NAMES.has(localNameWithoutPrefix(element)) && isInBody(element))
        .map(element => element.getBoundingClientRect());

    return [...textLineRects(root, isBodyText), ...elementRects]
        .reduce((bottom, rect) => rect.height > 0 ? Math.max(bottom, rect.bottom - top) : bottom, 0);
}

function isBodyText(node: Node): boolean {
    return Boolean(node.textContent?.trim()) && isInBody(node);
}

/** The ODT file is part of the DOM, with the text of its styles and metadata. */
function isInBody(node: Node): boolean {
    let hasBody = false;
    for (let element = node.parentElement; element; element = element.parentElement) {
        const name = localNameWithoutPrefix(element);
        if (NON_BODY_ELEMENT_NAMES.has(name)) return false;
        if (BODY_ELEMENT_NAMES.has(name) && isOdtElement(element)) hasBody = true;
    }

    return hasBody;
}

function isOdtElement(element: Element): boolean {
    return (element.namespaceURI ?? '').includes('opendocument') ||
        element.nodeName.toLowerCase().startsWith('office:');
}
