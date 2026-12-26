import { renderProblem } from './problemView';
import type { PandocProblemAction, PdfPlan } from '../../../core';

/** Says before an export which characters a PDF will lack, or why the plugin has chosen its engine. */
export class PdfWarnings {
    private readonly container: HTMLElement;
    private readonly solve: (action: PandocProblemAction) => void;
    private shown = '';

    constructor(container: HTMLElement, solve: (action: PandocProblemAction) => void) {
        this.container = container;
        this.solve = solve;
    }

    show(plan: PdfPlan | undefined): void {
        // A problem stops the export, and is shown in place of the preview.
        const { notice, warning } = plan?.problem ? {} : plan ?? {};
        const key = JSON.stringify([warning, notice]);
        // A button which has the focus should keep it.
        if (key === this.shown) return;
        this.shown = key;
        this.container.empty();
        if (warning) renderProblem(this.container, warning, this.solve).classList.add('is-warning');
        if (notice) renderProblem(this.container, notice, this.solve).classList.add('is-notice');
    }
}
