import { renderProblem } from '../modals/problemView';
import { createButton } from '../modals/controls';
import { createIcon, createIconButton } from './elements';
import type { PandocNoticePort } from '../../../core';

/**
 * The bar above the footer. It shows a running export and why one has failed. What comes after the
 * dialog was closed, or after a file was written, is shown by `notices` instead.
 */
export class ExportStatusBar implements PandocNoticePort {
    private readonly container: HTMLElement;
    private readonly notices: PandocNoticePort;
    private readonly onRunning: (isRunning: boolean) => void;
    private running?: { message: string; onCancel: () => void; hide: () => void };
    private hasFile = false;
    private isClosed = false;

    constructor(parent: HTMLElement, notices: PandocNoticePort, onRunning: (isRunning: boolean) => void) {
        this.container = parent.createDiv({ cls: 'pem-export-status' });
        this.notices = notices;
        this.onRunning = onRunning;
    }

    showProgress(message: string, onCancel: () => void): () => void {
        this.hasFile = false;
        if (this.isClosed) return this.notices.showProgress(message, onCancel);
        const strip = this.createStrip('is-running', 'status');
        createIcon(strip, 'loader-2', 'pem-export-spinner');
        strip.createSpan({ cls: 'pem-export-status-text', text: message });
        createButton(strip, 'Cancel export', onCancel);
        const running = { message, onCancel, hide: () => strip.remove() };
        this.running = running;
        this.onRunning(true);

        return () => {
            running.hide();
            if (this.running === running) this.running = undefined;
            if (!this.isClosed) this.onRunning(false);
        };
    }

    showError(message: string): void {
        if (this.isClosed) {
            this.notices.showError(message);
            return;
        }
        const strip = this.createStrip('is-error', 'alert');
        createIcon(strip, 'alert-circle');
        strip.createSpan({ cls: 'pem-export-status-text', text: message });
        this.addCloseButton(strip);
    }

    showProblem(...[problem, onAction]: Parameters<PandocNoticePort['showProblem']>): void {
        // The dialog closes after an export which only has a remark.
        if (this.isClosed || this.hasFile) {
            this.notices.showProblem(problem, onAction);
            return;
        }
        const strip = this.createStrip('is-error');
        createIcon(strip, 'alert-circle');
        renderProblem(strip.createDiv({ cls: 'pem-export-status-text' }), problem, action => {
            this.clear();
            onAction(action);
        });
        this.addCloseButton(strip);
    }

    showSuccess(message: string): void {
        this.hasFile = true;
        this.notices.showSuccess(message);
    }

    clear(): void {
        if (!this.running) this.container.empty();
    }

    /** An export which still runs goes on, and can still be cancelled. */
    dispose(): void {
        this.isClosed = true;
        const { running } = this;
        if (running) running.hide = this.notices.showProgress(running.message, running.onCancel);
    }

    private createStrip(kind: string, role?: string): HTMLElement {
        this.container.empty();
        return this.container.createDiv({ cls: `pem-export-strip ${kind}`, attr: role ? { role } : {} });
    }

    private addCloseButton(strip: HTMLElement): void {
        createIconButton(strip, 'x', 'Close message', () => this.clear());
    }
}
