import { Modal } from 'obsidian';
import type { App } from 'obsidian';

import { CitationStylePicker } from './CitationStylePicker';
import type { CitationPlan } from '../../../core';
import type { CitationFiles } from '../workspace/citationFiles';

/** Asks for the style of an export which was started without the export dialog. */
export class CitationStyleModal extends Modal {
    private readonly files: CitationFiles;
    private readonly plan: CitationPlan;
    private picker?: CitationStylePicker;
    private chosen?: string;
    private onResult: (style: string | undefined) => void = () => undefined;

    constructor(app: App, files: CitationFiles, plan: CitationPlan) {
        super(app);
        this.files = files;
        this.plan = plan;
    }

    /** Returns nothing if the user closes the dialog. */
    ask(): Promise<string | undefined> {
        return new Promise(resolve => {
            this.onResult = resolve;
            this.open();
            // Obsidian first moves the focus to the first control.
            this.picker?.open();
        });
    }

    onOpen(): void {
        this.titleEl.setText('Choose a citation style');
        const { defaultStyle, language, style } = this.plan;
        this.picker = new CitationStylePicker(this.contentEl, {
            label: 'Style',
            files: this.files,
            style,
            defaultStyle,
            language,
            onChoose: value => {
                this.chosen = value;
                this.close();
            }
        });
    }

    onClose(): void {
        this.contentEl.empty();
        this.onResult(this.chosen);
    }
}
