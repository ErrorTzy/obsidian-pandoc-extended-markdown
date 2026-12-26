import { createIconButton } from '../exportDialog/elements';
import { createButton } from './controls';
import { renderProblem } from './problemView';
import type { PandocPreviewResult, PandocProblem, PandocProblemAction } from '../../../core';
import type { PreviewArea } from '../renderers/types';

export interface ExportPreviewPaneConfig {
    /** Shows a new preview in the area of the pane. */
    refresh(): Promise<PandocPreviewResult>;
    /** Ends the preview which runs, so that `refresh` returns soon. */
    stop(): void;
    /** Does what the user has chosen after a problem. */
    solve?(action: PandocProblemAction): void;
    /** How long to wait after a change of the command. */
    debounceMs(): number;
    /** Leaves its space to the options. */
    hide?: () => void;
}

const STATUS_TEXTS: Record<PandocPreviewResult['status'], string> = {
    ready: 'Preview ready',
    blocked: 'Preview blocked',
    unavailable: 'Preview unavailable',
    failed: 'Preview failed',
    superseded: 'Preview stopped'
};

/** The right side of the export dialog. It runs one preview at a time. */
export class ExportPreviewPane implements PreviewArea {
    readonly container: HTMLElement;
    readonly toolbar: PreviewArea['toolbar'];

    private readonly config: ExportPreviewPaneConfig;
    private readonly statusEl: HTMLElement;
    /** For problems of a file which can be shown. */
    private readonly remarkEl: HTMLElement;
    private readonly refreshButton: HTMLButtonElement;
    private timer?: number;
    private isRunning = false;
    private isQueued = false;
    private isDisposed = false;
    private isHidden = false;
    /** Whether something has changed while the preview was hidden. */
    private isOutdated = false;

    constructor(parent: HTMLElement, config: ExportPreviewPaneConfig) {
        this.config = config;
        const pane = parent.createDiv({ cls: 'pem-pandoc-preview-pane' });
        const header = pane.createDiv({ cls: 'pem-pandoc-preview-header' });
        header.createSpan({ cls: 'pem-pandoc-preview-title', text: 'Preview' });
        this.toolbar = {
            left: header.createDiv({ cls: 'pem-pandoc-preview-toolbar-left' }),
            center: header.createDiv({ cls: 'pem-pandoc-preview-toolbar-center' })
        };
        const right = header.createDiv({ cls: 'pem-pandoc-preview-toolbar-right' });
        this.statusEl = right.createEl('span', {
            cls: 'pem-pandoc-preview-status',
            attr: { 'aria-live': 'polite' }
        });
        this.refreshButton = createIconButton(right, 'refresh-cw', 'Refresh', () => this.refreshAfter(0));
        this.refreshButton.addClass('pem-pandoc-preview-refresh');
        if (config.hide) {
            createIconButton(right, 'panel-right-close', 'Hide preview', config.hide).addClass('pem-pandoc-preview-hide');
        }
        this.remarkEl = pane.createDiv({ cls: 'pem-pandoc-preview-remark' });
        this.container = pane.createDiv({ cls: 'pem-pandoc-preview-body' });
    }

    refreshAfter(delayMs = this.config.debounceMs()): void {
        this.cancelRefresh();
        if (this.isDisposed) return;
        if (this.isHidden) {
            this.isOutdated = true;
            return;
        }
        this.timer = window.setTimeout(() => {
            void this.refresh();
        }, delayMs);
    }

    cancelRefresh(): void {
        window.clearTimeout(this.timer);
    }

    /** A hidden preview does not run Pandoc. */
    setHidden(isHidden: boolean): void {
        this.isHidden = isHidden;
        if (isHidden || !this.isOutdated) return;
        this.isOutdated = false;
        this.refreshAfter(0);
    }

    dispose(): void {
        this.isDisposed = true;
        this.cancelRefresh();
    }

    private async refresh(): Promise<void> {
        if (this.isRunning) {
            this.isQueued = true;
            this.showStatus('Preview pending', true);
            this.config.stop();
            return;
        }

        this.isRunning = true;
        this.showStatus('Refreshing...', true);
        this.showMessage('Rendering preview...');
        createButton(this.container, 'Stop', () => this.config.stop());
        const { status, error, problem } = await this.runRefresh();
        this.isRunning = false;

        this.showStatus(STATUS_TEXTS[status]);
        if (problem && status === 'ready') this.showProblem(this.remarkEl, problem);
        else if (problem) this.showProblem(this.clear(), problem);
        else if (error) this.showMessage(error);
        if (status === 'superseded') this.showMessage('The preview was stopped.');
        if (this.isQueued) {
            this.isQueued = false;
            this.refreshAfter(0);
        }
    }

    private async runRefresh(): Promise<PandocPreviewResult> {
        try {
            return await this.config.refresh();
        } catch (error) {
            return { status: 'failed', error: error instanceof Error ? error.message : String(error) };
        }
    }

    private showStatus(text: string, isLoading = false): void {
        this.statusEl.setText(text);
        this.statusEl.classList.toggle('is-ready', text === STATUS_TEXTS.ready);
        this.refreshButton.disabled = isLoading;
        this.refreshButton.classList.toggle('is-refreshing', isLoading);
        this.refreshButton.setAttribute('aria-label', isLoading ? text : 'Refresh');
    }

    /** Replaces the preview, and the controls which belong to it. */
    private showMessage(text: string): void {
        this.clear().createEl('p', { cls: 'pem-pandoc-preview-message', text });
    }

    private showProblem(container: HTMLElement, problem: PandocProblem): void {
        renderProblem(container, problem, action => this.config.solve?.(action));
    }

    private clear(): HTMLElement {
        [this.toolbar.left, this.toolbar.center, this.remarkEl, this.container].forEach(element => element.empty());
        return this.container;
    }
}
