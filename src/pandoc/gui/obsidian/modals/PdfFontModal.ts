import { Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';

import { PdfFontOptions } from './PdfFontOptions';
import { PdfWarnings } from './PdfWarnings';
import type { PdfFontOptionsConfig } from './PdfFontOptions';
import type { PdfPlan } from '../../../core';

export interface PdfFontModalConfig extends PdfFontOptionsConfig {
    /** Chooses again, also from fonts which were installed meanwhile. */
    updatePlan: () => Promise<PdfPlan | undefined>;
}

/** Asks for the fonts of an export which was started without the export dialog. */
export class PdfFontModal extends Modal {
    private readonly config: PdfFontModalConfig;
    private readonly plan: PdfPlan | undefined;
    private isAccepted = false;
    private onResult: (isAccepted: boolean) => void = () => undefined;

    constructor(app: App, plan: PdfPlan | undefined, config: PdfFontModalConfig) {
        super(app);
        this.plan = plan;
        this.config = config;
    }

    /** Returns whether the user wants to export again. */
    ask(): Promise<boolean> {
        return new Promise(resolve => {
            this.onResult = resolve;
            this.open();
        });
    }

    onOpen(): void {
        this.titleEl.setText('Choose a font');
        const options = new PdfFontOptions(this.contentEl, this.config);
        const warnings = new PdfWarnings(this.contentEl.createDiv(), () => void this.config.updatePlan().then(show));
        const show = (plan: PdfPlan | undefined) => {
            options.show(plan);
            warnings.show(withoutPresetActions(plan));
        };
        show(this.plan);
        options.open();
        new Setting(this.contentEl).addButton(button => button
            .setButtonText('Export')
            .setCta()
            .onClick(() => {
                this.isAccepted = true;
                this.close();
            }));
    }

    onClose(): void {
        this.contentEl.empty();
        this.onResult(this.isAccepted);
    }
}

/** The preset cannot be changed here. */
function withoutPresetActions(plan: PdfPlan | undefined): PdfPlan | undefined {
    const warning = plan?.warning && { ...plan.warning, actions: ['check-again' as const] };
    return plan && { ...plan, warning, notice: undefined };
}
