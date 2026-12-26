import { Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';

import { PdfFontOptions } from './PdfFontOptions';
import type { PdfFontOptionsConfig } from './PdfFontOptions';
import type { PdfPlan } from '../../../core';

/** Asks for the fonts of an export which was started without the export dialog. */
export class PdfFontModal extends Modal {
    private readonly config: PdfFontOptionsConfig;
    private readonly plan: PdfPlan | undefined;
    private isAccepted = false;
    private onResult: (isAccepted: boolean) => void = () => undefined;

    constructor(app: App, plan: PdfPlan | undefined, config: PdfFontOptionsConfig) {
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
        options.show(this.plan);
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
