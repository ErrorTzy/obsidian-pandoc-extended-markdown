import { fileTypesOfTile, SIMPLE_CONTROLS } from '../../../core';
import { CitationOptions } from '../modals/CitationOptions';
import { createButton, createSelect } from '../modals/controls';
import { PdfFontOptions } from '../modals/PdfFontOptions';
import { CommandView } from './commandView';
import { createSettingRow } from './settingRow';
import { SimpleControlView } from './simpleControlView';
import type { AfterExport, CitationPlan, PdfPlan } from '../../../core';
import type { ExportDialog, ExportDialogPart } from './dialog';

export interface SimpleOptionsConfig {
    dialog: ExportDialog;
    folds: Map<string, boolean>;
    /** Adds the choice of the preset. */
    renderPresets: (container: HTMLElement) => void;
}

const AFTER_EXPORT: Array<{ value: AfterExport; text: string }> = [
    { value: 'message', text: 'Show a message' },
    { value: 'open', text: 'Open the file' },
    { value: 'folder', text: 'Show it in its folder' }
];
const CITATIONS_AFTER = 'numbers';

/** The few options which most people need, in plain words. */
export class SimpleOptions implements ExportDialogPart {
    private readonly config: SimpleOptionsConfig;
    private readonly fonts: PdfFontOptions;
    private readonly citations: CitationOptions;
    private readonly parts: ExportDialogPart[] = [];

    constructor(parent: HTMLElement, config: SimpleOptionsConfig) {
        this.config = config;
        const { dialog } = config;
        const container = parent.createDiv({ cls: 'pem-export-simple' });
        const type = dialog.controller.fileType();
        if (type.tile === 'slides') this.renderKindsOfSlides(container);
        this.fonts = new PdfFontOptions(container, { library: dialog.fontLibrary, onChoose: dialog.chooseFont });
        config.renderPresets(container);

        const settings = container.createDiv({ cls: 'pem-export-settings' });
        if (type.id === 'custom') this.renderOwnCommand(settings);
        const ids = type.controls;
        // What belongs to the contents, up to the numbers of the headings, comes before the citations.
        const contents = ids.slice(0, ids.includes(CITATIONS_AFTER) ? ids.indexOf(CITATIONS_AFTER) + 1 : ids.length);
        for (const id of contents) this.parts.push(new SimpleControlView(settings, SIMPLE_CONTROLS[id], dialog));
        this.citations = new CitationOptions(settings.createDiv({ cls: 'pem-export-citations' }), {
            files: dialog.citationFiles,
            onChange: change => {
                dialog.controller.changeCitations(change);
                dialog.onChange();
            }
        });
        for (const id of ids.slice(contents.length)) {
            this.parts.push(new SimpleControlView(settings, SIMPLE_CONTROLS[id], dialog));
        }
        this.renderAfterExport(settings);
        this.parts.push(new CommandView(container, dialog, config.folds));
    }

    update(): void {
        this.parts.forEach(part => part.update());
    }

    showPlans(plan: PdfPlan | undefined, citations: CitationPlan | undefined): void {
        this.fonts.show(plan);
        this.citations.show(citations);
    }

    openFonts(): boolean {
        return this.fonts.open();
    }

    openStyles(): boolean {
        return this.citations.openStyles();
    }

    private renderKindsOfSlides(container: HTMLElement): void {
        const { controller, render } = this.config.dialog;
        const group = container.createEl('fieldset', { cls: 'pem-export-kinds' });
        group.createEl('legend', { text: 'Kind of slides' });
        const selected = controller.fileType().id;
        for (const { id, name, description = '' } of fileTypesOfTile('slides')) {
            const label = group.createEl('label', { cls: 'pem-export-kind', attr: { 'data-focus-key': `kind ${id}` } });
            const input = label.createEl('input', { type: 'radio', attr: { name: 'pem-export-kind' } });
            input.checked = id === selected;
            label.classList.toggle('is-selected', input.checked);
            const texts = label.createSpan();
            texts.createSpan({ cls: 'pem-export-kind-name', text: name });
            if (input.checked) texts.createSpan({ cls: 'pem-export-setting-description', text: description });
            input.onchange = () => {
                controller.selectType(id);
                render(0);
            };
        }
    }

    private renderOwnCommand(container: HTMLElement): void {
        const { control } = createSettingRow(
            container, 'This preset runs your own command', 'It can be changed in the settings of this plugin.'
        );
        createButton(control, 'Edit…', this.config.dialog.managePresets);
    }

    private renderAfterExport(container: HTMLElement): void {
        const { dialog } = this.config;
        const { control } = createSettingRow(container, 'After the export');
        const select = createSelect(control, AFTER_EXPORT, { label: 'After the export' });
        const update = () => {
            select.value = dialog.controller.presets.selectedDraft().afterExport ?? dialog.getAfterExport();
        };
        select.onchange = () => {
            const draft = dialog.controller.presets.selectedDraft();
            const value = select.value as AfterExport;
            // A preset only has a choice of its own if it was given one.
            if (draft.afterExport === undefined) {
                dialog.setAfterExport(value);
                return;
            }
            draft.afterExport = value;
            dialog.onChange();
        };
        this.parts.push({ update });
        update();
    }
}
