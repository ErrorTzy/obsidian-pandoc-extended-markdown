import { fileTypesOfTile, SIMPLE_CONTROLS } from '../../../core';
import { CitationOptions } from '../modals/CitationOptions';
import { createButton, createSelect } from '../modals/controls';
import { PdfFontOptions } from '../modals/PdfFontOptions';
import { CommandView } from './commandView';
import { createSettingRow } from './settingRow';
import { OwnCommandOptions } from './ownCommandOptions';
import { PresetStyleOption } from './presetStyleOption';
import { SimpleControlView } from './simpleControlView';
import type { AfterExport, CitationPlan, PdfPlan } from '../../../core';
import type { ExportDialog, ExportDialogPart, PresetEditorDialog } from './dialog';

export interface SimpleOptionsConfig {
    dialog: ExportDialog | PresetEditorDialog;
    folds: Map<string, boolean>;
    /** What is said about the command. */
    commandNote?: string;
    /** Adds the choice of the preset. */
    renderPresets: (container: HTMLElement) => void;
}

const AFTER_EXPORT: Array<{ value: AfterExport; text: string }> = [
    { value: 'message', text: 'Show a message' },
    { value: 'open', text: 'Open the file' },
    { value: 'folder', text: 'Show it in its folder' }
];
/** The preset leaves it to the choice in the export dialog. */
const LAST_CHOICE = '';
const CITATIONS_AFTER = 'numbers';

/** The few options which most people need, in plain words. */
export class SimpleOptions implements ExportDialogPart {
    private readonly config: SimpleOptionsConfig;
    private readonly fonts?: PdfFontOptions;
    private readonly citations?: CitationOptions;
    private readonly parts: ExportDialogPart[] = [];

    constructor(parent: HTMLElement, config: SimpleOptionsConfig) {
        this.config = config;
        const { dialog } = config;
        const container = parent.createDiv({ cls: 'pem-export-simple' });
        const type = dialog.controller.fileType();
        // Another kind of slides is another preset, which the editor has in its list.
        if (type.tile === 'slides' && dialog.kind === 'export') this.renderKindsOfSlides(container);
        if (dialog.kind === 'export') {
            this.fonts = new PdfFontOptions(container, { library: dialog.fontLibrary, onChoose: dialog.chooseFont });
        }
        config.renderPresets(container);

        const settings = container.createDiv({ cls: 'pem-export-settings' });
        if (type.id === 'custom') this.renderOwnCommand(settings, dialog);
        const ids = type.controls;
        // What belongs to the contents, up to the numbers of the headings, comes before the citations.
        const contents = ids.slice(0, ids.includes(CITATIONS_AFTER) ? ids.indexOf(CITATIONS_AFTER) + 1 : ids.length);
        for (const id of contents) this.parts.push(new SimpleControlView(settings, SIMPLE_CONTROLS[id], dialog));
        if (dialog.kind === 'export') {
            this.citations = new CitationOptions(settings.createDiv({ cls: 'pem-export-citations' }), {
                files: dialog.citationFiles,
                onChange: change => {
                    dialog.controller.changeCitations(change);
                    dialog.onChange();
                }
            });
        } else if (PresetStyleOption.isFor(type)) this.parts.push(new PresetStyleOption(settings, dialog));
        for (const id of ids.slice(contents.length)) {
            this.parts.push(new SimpleControlView(settings, SIMPLE_CONTROLS[id], dialog));
        }
        this.renderAfterExport(settings, dialog);
        this.parts.push(new CommandView(container, dialog, config.folds, config.commandNote));
    }

    update(): void {
        this.parts.forEach(part => part.update());
    }

    showPlans(plan: PdfPlan | undefined, citations: CitationPlan | undefined): void {
        this.fonts?.show(plan);
        this.citations?.show(citations);
    }

    openFonts(): boolean {
        return this.fonts?.open() ?? false;
    }

    openStyles(): boolean {
        return this.citations?.openStyles() ?? false;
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

    private renderOwnCommand(container: HTMLElement, dialog: ExportDialog | PresetEditorDialog): void {
        if (dialog.kind === 'presets') {
            new OwnCommandOptions(container, dialog);
            return;
        }
        const { control } = createSettingRow(
            container, 'This preset runs your own command', 'It can be changed in the editor of the presets.'
        );
        createButton(control, 'Edit…', dialog.managePresets);
    }

    /** In the export dialog, it is for all exports unless the preset has a choice of its own. */
    private renderAfterExport(container: HTMLElement, dialog: ExportDialog | PresetEditorDialog): void {
        const { control } = createSettingRow(container, 'After the export');
        const select = createSelect(control, [
            ...(dialog.kind === 'presets' ? [{ value: LAST_CHOICE, text: 'As chosen last' }] : []),
            ...AFTER_EXPORT
        ], { label: 'After the export' });
        const draft = () => dialog.controller.presets.selectedDraft();
        const update = () => {
            select.value = draft().afterExport ?? (dialog.kind === 'export' ? dialog.getAfterExport() : LAST_CHOICE);
        };
        select.onchange = () => {
            const value = select.value === LAST_CHOICE ? undefined : select.value as AfterExport;
            if (dialog.kind === 'export' && value && draft().afterExport === undefined) {
                dialog.setAfterExport(value);
                return;
            }
            draft().afterExport = value;
            dialog.onChange();
        };
        this.parts.push({ update });
        update();
    }
}
