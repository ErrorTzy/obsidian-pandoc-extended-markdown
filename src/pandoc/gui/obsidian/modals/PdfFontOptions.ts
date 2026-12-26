import { FontPicker } from './FontPicker';
import { scriptInfo } from '../../../core';
import type { FontScript, PdfFontChoice, PdfFontLibrary, PdfPlan } from '../../../core';

export interface PdfFontOptionsConfig {
    library: PdfFontLibrary;
    onChoose: (script: FontScript, family: string) => void;
}

const SOURCES = { note: 'in the properties of this note', preset: 'in this preset' };

/** Shows the fonts for the characters of a note which LaTeX lacks, or nothing if it has them all. */
export class PdfFontOptions {
    private readonly container: HTMLElement;
    private readonly config: PdfFontOptionsConfig;
    private pickers: FontPicker[] = [];
    private shown = '';

    constructor(parent: HTMLElement, config: PdfFontOptionsConfig) {
        this.container = parent.createDiv({ cls: 'pem-pandoc-pdf-fonts' });
        this.config = config;
    }

    show(plan: PdfPlan | undefined): void {
        const fonts = plan?.problem ? [] : plan?.fonts ?? [];
        const key = JSON.stringify(fonts);
        // A picker which is open should stay so.
        if (key === this.shown) return;
        this.shown = key;
        const focused = this.pickers.findIndex(picker => picker.hasFocus());
        this.container.empty();
        this.pickers = [];
        for (const font of fonts) this.renderFont(font);
        this.pickers[focused]?.focus();
        if (this.pickers.length > 0) void this.showLimits();
    }

    /** Opens the first list. Returns false if there is no font to choose. */
    open(): boolean {
        const picker = this.pickers[0];
        picker?.open();
        return picker !== undefined;
    }

    private renderFont(font: PdfFontChoice): void {
        const { family, missing, sample, script, setBy } = font;
        const label = `Font for ${scriptInfo(script).name}`;
        if (setBy) {
            this.renderNote(`${label}: ${setBy.value}, set ${SOURCES[setBy.source]}.`);
            return;
        }
        if (family) {
            this.pickers.push(new FontPicker(this.container, {
                label,
                sample,
                family,
                listFonts: () => this.config.library.listFitting(font, missing),
                onChoose: chosen => this.config.onChoose(script, chosen)
            }));
        }
        if (missing.length > 0) {
            this.renderNote(`LaTeX cannot show these characters here: ${String.fromCodePoint(...missing.slice(0, 20))}`);
        }
    }

    private async showLimits(): Promise<void> {
        const { container, shown } = this;
        if (await this.config.library.isComplete() || shown !== this.shown) return;
        container.createEl('p', {
            cls: 'pem-pandoc-pdf-font-note',
            text: 'Only fonts of the system are listed. For all fonts, download Obsidian again and install it.'
        });
    }

    private renderNote(text: string): void {
        this.container.createEl('p', { cls: 'pem-pandoc-pdf-font-note', text });
    }
}
