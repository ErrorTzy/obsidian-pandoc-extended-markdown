import { describe, expect, it, jest } from '@jest/globals';

import { PreviewPager } from '../../../src/pandoc/gui/obsidian/renderers/shared/previewPager';
import { createPreviewArea, notifyResize } from './guiFixture';

describe('PreviewPager', () => {
    it('does not scale the stage before it knows the size of the page', () => {
        const { zoom, zoomInput } = createPager({ width: 400, height: 500 });

        setInput(zoomInput, '200%');

        expect(zoom()).toBe(1);
    });

    it('counts the size at which the page fits as 100%', () => {
        const { pager, zoom, zoomInput } = createPager({ width: 1000, height: 420 });

        pager.setPageSize({ widthPx: 800, heightPx: 1000 });

        expect(zoom()).toBe(0.42);
        expect(zoomInput.value).toBe('100%');
    });

    it('shows a page in its own size while the viewport has no size', () => {
        const { pager, resize, zoom } = createPager();

        pager.setPageSize({ widthPx: 800, heightPx: 1000 });
        expect(zoom()).toBe(1);

        resize({ width: 400, height: 1000 });
        expect(zoom()).toBe(0.5);
    });

    it('applies edited zoom percentages relative to the fitted size', () => {
        const { pager, zoom, zoomInput } = createPager({ width: 400, height: 500 });
        pager.setPageSize({ widthPx: 800, heightPx: 1000 });

        setInput(zoomInput, '114%');

        expect(zoomInput.value).toBe('114%');
        expect(zoom()).toBe(0.57);
    });

    it('keeps the zoom of an enlarged page when the size of the viewport changes', () => {
        const { pager, resize, zoom, zoomInput } = createPager({ width: 400, height: 500 });
        pager.setPageSize({ widthPx: 800, heightPx: 1000 });
        setInput(zoomInput, '300%');

        notifyResize();
        expect(zoom()).toBe(1.5);

        resize({ width: 800, height: 1000 });
        expect(zoom()).toBe(3);
    });

    it('fits each page if the pages have several sizes', () => {
        const { pager, zoom } = createPager({ width: 400, height: 500 });

        pager.setPageSize({ widthPx: 800, heightPx: 1000 });
        pager.setPageSize({ widthPx: 1000, heightPx: 800 });

        expect(zoom()).toBe(0.4);
    });

    it('reports a page only if it changes', () => {
        const { area, onPageChange, pager } = createPager();
        pager.setPageCount(3);
        const pageInput = area.toolbar.center.querySelector('input')!;

        setInput(pageInput, '9');
        setInput(pageInput, '3');
        setInput(pageInput, 'x');

        expect(onPageChange.mock.calls).toEqual([[2]]);
        expect(pageInput.value).toBe('3');
    });

    it('keeps side navigation outside the scroll viewport', () => {
        const { pager } = createPager();

        const overlay = pager.host.querySelector('.pem-pandoc-paged-preview-side-nav-overlay');
        const zones = pager.host.querySelectorAll('.pem-pandoc-paged-preview-side-nav-zone');
        const previous = pager.host.querySelector('[aria-label="Previous page"]');
        const next = pager.host.querySelector('[aria-label="Next page"]');

        expect(overlay).not.toBeNull();
        expect(zones).toHaveLength(2);
        expect(pager.viewport.contains(previous)).toBe(false);
        expect(pager.viewport.contains(next)).toBe(false);
        expect(overlay?.contains(previous)).toBe(true);
        expect(overlay?.contains(next)).toBe(true);
        expect(zones[0].contains(previous)).toBe(true);
        expect(zones[1].contains(next)).toBe(true);
    });

    it('sets side navigation hover state when entering side zones', () => {
        const { pager } = createPager();
        pager.setPageCount(3);
        const leftZone = pager.host.querySelector<HTMLElement>(
            '.pem-pandoc-paged-preview-side-nav-zone.is-left'
        );
        const rightZone = pager.host.querySelector<HTMLElement>(
            '.pem-pandoc-paged-preview-side-nav-zone.is-right'
        );
        const previous = pager.host.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
        const next = pager.host.querySelector<HTMLButtonElement>('[aria-label="Next page"]');
        pager.setPage(1);

        leftZone?.dispatchEvent(new MouseEvent('mouseenter'));

        expect(pager.host.classList.contains('is-hovering-left')).toBe(true);
        expect(pager.host.classList.contains('is-hovering-right')).toBe(false);
        expect(previous?.style.opacity).toBe('0.42');
        expect(next?.style.opacity).toBe('');

        rightZone?.dispatchEvent(new MouseEvent('mouseenter'));

        expect(pager.host.classList.contains('is-hovering-left')).toBe(false);
        expect(pager.host.classList.contains('is-hovering-right')).toBe(true);
        expect(previous?.style.opacity).toBe('');
        expect(next?.style.opacity).toBe('0.42');
    });

    it('uses SVG chevrons for side navigation buttons', () => {
        const { pager } = createPager();
        const previous = pager.host.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
        const next = pager.host.querySelector<HTMLButtonElement>('[aria-label="Next page"]');

        expect(previous?.textContent).toBe('');
        expect(next?.textContent).toBe('');
        expect(previous?.querySelector('svg path')?.getAttribute('d')).toBe('M15 18l-6-6 6-6');
        expect(next?.querySelector('svg path')?.getAttribute('d')).toBe('M9 18l6-6-6-6');
    });

    it('disables previous on the first page and next on the last page', () => {
        const { pager } = createPager();
        pager.setPageCount(3);
        const previous = pager.host.querySelector<HTMLButtonElement>('[aria-label="Previous page"]');
        const next = pager.host.querySelector<HTMLButtonElement>('[aria-label="Next page"]');

        expect(previous?.disabled).toBe(true);
        expect(next?.disabled).toBe(false);

        pager.setPage(2);

        expect(previous?.disabled).toBe(false);
        expect(next?.disabled).toBe(true);
    });
});

function createPager(viewportSize = { width: 0, height: 0 }) {
    const area = createPreviewArea();
    const onPageChange = jest.fn();
    const pager = new PreviewPager(area, { onPageChange });
    const resize = ({ width, height }: typeof viewportSize) => {
        Object.defineProperty(pager.viewport, 'offsetWidth', { configurable: true, value: width });
        Object.defineProperty(pager.viewport, 'offsetHeight', { configurable: true, value: height });
        notifyResize();
    };
    resize(viewportSize);

    return {
        area,
        onPageChange,
        pager,
        resize,
        zoom: () => Number(pager.host.style.getPropertyValue('--pem-pandoc-preview-zoom') || 1),
        zoomInput: area.toolbar.left.querySelector('input')!
    };
}

function setInput(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('change'));
}
