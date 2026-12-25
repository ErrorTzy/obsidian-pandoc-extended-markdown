import type { PreviewPageSize } from '../pageSizes';

export function applyPageSize(element: HTMLElement, { widthPx, heightPx }: PreviewPageSize): void {
    element.style.width = `${widthPx}px`;
    element.style.height = `${heightPx}px`;
}
