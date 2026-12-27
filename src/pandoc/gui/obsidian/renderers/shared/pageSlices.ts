/**
 * The highest box of text which is taken as a line, in CSS pixels. This is about the line of letters of
 * 75 points. Higher text is not kept whole, so a page break can cut it.
 */
const MAX_TEXT_LINE_HEIGHT = 120;
const ATOMIC_ELEMENT_NAMES = new Set([
    'canvas', 'embed', 'frame', 'iframe', 'image', 'img', 'object', 'pre', 'svg', 'table', 'video'
]);

/** Something which should not be cut, like a line of text. */
export interface PageBox {
    top: number;
    bottom: number;
}

/** The part of a long document which one page shows. */
export interface PageSlice {
    start: number;
    height: number;
}

/** Cuts a long document into pages, above what does not fit on a page as a whole. */
export function calculateNaturalPageSlices(
    options: {
        flowStart: number;
        flowEnd: number;
        pageHeight: number;
        unbreakableBoxes: PageBox[];
    }
): PageSlice[] {
    const flowStart = Math.max(0, options.flowStart);
    const flowEnd = Math.max(flowStart, options.flowEnd);
    const pageHeight = Math.max(1, options.pageHeight);
    const boxes = normalizeBoxes(options.unbreakableBoxes, flowStart, flowEnd);
    const slices: PageSlice[] = [];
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

/** The lines and elements of `root` which should not be cut, measured from its top. */
export function collectUnbreakableBoxes(root: HTMLElement): PageBox[] {
    const { top } = root.getBoundingClientRect();
    const atomicRects = Array.from(root.querySelectorAll('*'))
        .filter(element => ATOMIC_ELEMENT_NAMES.has(element.localName.toLowerCase()))
        .flatMap(element => Array.from(element.getClientRects()));

    return [...textLineRects(root), ...atomicRects]
        .filter(rect => rect.height > 0.5 && rect.width > 0.5)
        .map(rect => ({ top: rect.top - top, bottom: rect.bottom - top }));
}

/** Where the lines of text in `root` are, which can be in the document of a frame. */
function textLineRects(root: HTMLElement): DOMRect[] {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = root.ownerDocument.createRange();
    const rects: DOMRect[] = [];

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        rects.push(...Array.from(range.getClientRects()).filter(({ height }) => height <= MAX_TEXT_LINE_HEIGHT));
    }

    return rects;
}

function normalizeBoxes(boxes: PageBox[], flowStart: number, flowEnd: number): PageBox[] {
    return boxes
        .map(box => ({
            top: Math.max(flowStart, box.top),
            bottom: Math.min(flowEnd, box.bottom)
        }))
        .filter(box => box.bottom > box.top + 0.5)
        .sort((first, second) => first.top - second.top || first.bottom - second.bottom);
}

function naturalPageBoundary(start: number, target: number, pageHeight: number, boxes: PageBox[]): number {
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
