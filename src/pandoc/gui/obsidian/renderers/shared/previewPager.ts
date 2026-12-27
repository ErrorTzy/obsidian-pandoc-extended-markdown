import { setTooltip } from 'obsidian';

import type { PreviewPageSize } from '../pageSizes';
import type { PreviewArea } from '../types';

export interface PreviewPagerOptions {
    pageLabel?: string;
    /** One line above the pages, about what the preview cannot show. */
    notice?: string;
    onPageChange: (pageIndex: number) => void;
}

/**
 * Shows one page at a time on its `stage`, with controls for the page and the zoom.
 * The renderer puts the page there, and says how large it is and how many there are.
 */
export class PreviewPager {
    readonly host: HTMLElement;
    readonly viewportShell: HTMLElement;
    readonly viewport: HTMLElement;
    readonly stage: HTMLElement;
    /** Takes the space of the scaled stage. */
    private readonly stageBox: HTMLElement;

    private readonly pageInput: HTMLInputElement;
    private readonly pageTotalEl: HTMLElement;
    private readonly previousButton: HTMLButtonElement;
    private readonly nextButton: HTMLButtonElement;
    private readonly zoomInput: HTMLInputElement;
    private readonly pageLabel: string;
    private readonly onPageChange: (pageIndex: number) => void;
    private pageSize?: PreviewPageSize;
    private fitScale = 1;
    private pageIndex = 0;
    private pageCount = 1;
    private zoom = 1;

    constructor({ container, toolbar }: PreviewArea, options: PreviewPagerOptions) {
        this.pageLabel = options.pageLabel ?? 'Page';
        this.onPageChange = options.onPageChange;
        this.host = container.createDiv({ cls: 'pem-pandoc-paged-preview' });
        if (options.notice) {
            this.host.addClass('has-notice');
            this.host.createDiv({
                cls: 'pem-pandoc-paged-preview-notice',
                text: options.notice,
                attr: { 'aria-live': 'polite' }
            });
        }

        const zoomControls = toolbar.left.createDiv({ cls: 'pem-pandoc-paged-preview-zoom' });
        this.createButton(zoomControls, '-', 'Zoom out', () => this.setZoom(this.zoom - 0.1));
        this.zoomInput = zoomControls.createEl('input', {
            cls: 'pem-pandoc-paged-preview-zoom-value',
            attr: {
                'aria-label': 'Zoom percentage',
                inputmode: 'decimal',
                type: 'text',
                value: '100%'
            }
        });
        this.createButton(zoomControls, '+', 'Zoom in', () => this.setZoom(this.zoom + 0.1));

        const pageControls = toolbar.center.createDiv({ cls: 'pem-pandoc-paged-preview-page-controls' });
        pageControls.createEl('span', {
            cls: 'pem-pandoc-paged-preview-page-label',
            text: this.pageLabel
        });
        this.pageInput = pageControls.createEl('input', {
            attr: {
                'aria-label': `${this.pageLabel} number`,
                min: '1',
                type: 'number',
                value: '1'
            }
        });
        this.pageTotalEl = pageControls.createEl('span', { cls: 'pem-pandoc-paged-preview-page-total' });

        this.viewportShell = this.host.createDiv({ cls: 'pem-pandoc-paged-preview-viewport-shell' });
        this.viewport = this.viewportShell.createDiv({ cls: 'pem-pandoc-paged-preview-viewport' });
        this.stageBox = this.viewport.createDiv({ cls: 'pem-pandoc-paged-preview-stage-box' });
        this.stage = this.stageBox.createDiv({ cls: 'pem-pandoc-paged-preview-stage' });
        const sideNavOverlay = this.viewportShell.createDiv({
            cls: 'pem-pandoc-paged-preview-side-nav-overlay'
        });
        const previousZone = sideNavOverlay.createDiv({
            cls: 'pem-pandoc-paged-preview-side-nav-zone is-left'
        });
        const nextZone = sideNavOverlay.createDiv({
            cls: 'pem-pandoc-paged-preview-side-nav-zone is-right'
        });
        this.installSideNavigationZoneHover(previousZone, 'left');
        this.installSideNavigationZoneHover(nextZone, 'right');

        this.previousButton = this.createSideNavButton(previousZone, 'left', `Previous ${this.pageLabel.toLowerCase()}`, () => {
            this.setPage(this.pageIndex - 1);
        });
        this.nextButton = this.createSideNavButton(nextZone, 'right', `Next ${this.pageLabel.toLowerCase()}`, () => {
            this.setPage(this.pageIndex + 1);
        });
        this.viewportShell.onmousemove = event => this.updateSideNavigation(event);
        this.viewportShell.onmouseleave = () => {
            this.host.classList.remove('is-hovering-left', 'is-hovering-right');
        };

        this.pageInput.onchange = () => {
            const requestedPage = Number.parseInt(this.pageInput.value, 10);
            this.setPage(Number.isFinite(requestedPage) ? requestedPage - 1 : this.pageIndex);
        };
        this.pageInput.onkeydown = event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                this.pageInput.blur();
                this.pageInput.dispatchEvent(new Event('change'));
            }
        };
        this.zoomInput.onclick = () => this.zoomInput.select();
        this.zoomInput.onfocus = () => this.zoomInput.select();
        this.zoomInput.onchange = () => this.commitZoomInput();
        this.zoomInput.onkeydown = event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                this.zoomInput.blur();
                this.commitZoomInput();
                return;
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                this.updateZoomInput();
                this.zoomInput.blur();
            }
        };

        new ResizeObserver(() => this.refreshFit()).observe(this.viewport);
        this.update();
    }

    get currentPageIndex(): number {
        return this.pageIndex;
    }

    setPageCount(pageCount: number): void {
        this.pageCount = Math.max(1, pageCount);
        this.update();
    }

    /** Fits a page of this size into the preview. Until then, the stage is not scaled. */
    setPageSize(pageSize: PreviewPageSize): void {
        this.pageSize = pageSize;
        this.refreshFit();
    }

    setPage(pageIndex: number): void {
        const nextPage = Math.max(0, Math.min(this.pageCount - 1, pageIndex));
        const changed = nextPage !== this.pageIndex;
        this.pageIndex = nextPage;
        this.update();
        if (changed) this.onPageChange(nextPage);
    }

    private refreshFit(): void {
        if (!this.pageSize) return;

        const style = window.getComputedStyle(this.viewport);
        // Not the client size, as this changes with the scroll bars, which depend on the scale.
        const width = this.viewport.offsetWidth - cssPixels(style.paddingLeft) - cssPixels(style.paddingRight);
        const height = this.viewport.offsetHeight - cssPixels(style.paddingTop) - cssPixels(style.paddingBottom);
        // Before the dialog has a layout, the viewport has no size.
        this.fitScale = width > 0 && height > 0 ?
            Math.min(width / this.pageSize.widthPx, height / this.pageSize.heightPx) :
            1;
        this.update();
    }

    private setZoom(zoom: number): void {
        this.zoom = Math.max(0.1, Math.min(4, Math.round(zoom * 100) / 100));
        this.update();
    }

    private update(): void {
        if (this.pageSize) {
            const stageScale = this.fitScale * this.zoom;
            this.host.style.setProperty('--pem-pandoc-preview-zoom', stageScale.toFixed(4));
            this.stageBox.style.width = `${this.pageSize.widthPx * stageScale}px`;
            this.stageBox.style.height = `${this.pageSize.heightPx * stageScale}px`;
        }
        if (document.activeElement !== this.zoomInput) {
            this.updateZoomInput();
        }
        this.pageInput.max = String(this.pageCount);
        this.pageInput.value = String(this.pageIndex + 1);
        this.pageTotalEl.textContent = `of ${this.pageCount}`;
        this.previousButton.disabled = this.pageIndex <= 0;
        this.nextButton.disabled = this.pageIndex >= this.pageCount - 1;
        this.previousButton.setAttribute('aria-disabled', String(this.previousButton.disabled));
        this.nextButton.setAttribute('aria-disabled', String(this.nextButton.disabled));
    }

    private commitZoomInput(): void {
        const parsed = parseZoomInput(this.zoomInput.value);
        if (parsed) {
            this.setZoom(parsed);
            return;
        }

        this.updateZoomInput();
    }

    private updateZoomInput(): void {
        this.zoomInput.value = `${Math.round(this.zoom * 100)}%`;
    }

    private updateSideNavigation(event: MouseEvent): void {
        const rect = this.viewportShell.getBoundingClientRect();
        const position = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5;
        this.setSideNavigationHover(
            position <= 0.2 ? 'left' :
                position >= 0.8 ? 'right' :
                    undefined
        );
    }

    private setSideNavigationHover(side: 'left' | 'right' | undefined): void {
        this.host.classList.toggle('is-hovering-left', side === 'left');
        this.host.classList.toggle('is-hovering-right', side === 'right');
        this.previousButton.style.opacity = side === 'left' && !this.previousButton.disabled ? '0.42' : '';
        this.nextButton.style.opacity = side === 'right' && !this.nextButton.disabled ? '0.42' : '';
    }

    private installSideNavigationZoneHover(
        zone: HTMLElement,
        side: 'left' | 'right'
    ): void {
        const activate = () => this.setSideNavigationHover(side);
        zone.onmouseenter = activate;
        zone.onpointerenter = activate;
        zone.onmousemove = activate;
    }

    private createSideNavButton(
        container: HTMLElement,
        direction: 'left' | 'right',
        label: string,
        onClick: () => void
    ): HTMLButtonElement {
        const button = container.createEl('button', {
            cls: `pem-pandoc-paged-preview-side-nav is-${direction}`,
            attr: { 'aria-label': label }
        });
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', direction === 'left' ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6');
        svg.appendChild(path);
        button.appendChild(svg);
        setTooltip(button, label);
        button.onclick = onClick;
        return button;
    }

    private createButton(
        container: HTMLElement,
        text: string,
        label: string,
        onClick: () => void
    ): HTMLButtonElement {
        const button = container.createEl('button', { text, attr: { 'aria-label': label } });
        setTooltip(button, label);
        button.onclick = onClick;
        return button;
    }
}

function parseZoomInput(value: string): number | undefined {
    const normalized = value.trim().replace(/%$/, '');
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
    return parsed / 100;
}

function cssPixels(value: string): number {
    const pixels = Number.parseFloat(value);
    return Number.isFinite(pixels) ? pixels : 0;
}
