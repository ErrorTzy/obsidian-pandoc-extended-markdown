import { Notice } from 'obsidian';

import { createButton, createSelect, createTextField } from './controls';
import type { ExportProfile, PandocPresetManager, ValidationIssue } from '../../../core';

export interface PresetOptionsContext {
    presets: PandocPresetManager;
    validate: () => ValidationIssue[];
    saveSelected: () => ExportProfile[];
    /** Saves the presets without the deleted ones at once. Without it, deletions wait for the dialog. */
    saveDeletions?: () => ExportProfile[];
    writeSettings: (profiles: ExportProfile[]) => Promise<void>;
    /** Draws the dialog anew, after a change of more than the name. */
    render: () => void;
    /** Updates what is derived from the preset, after a change of the name. */
    onNameChange: () => void;
}

/** The part of both preset dialogs which selects, names and saves presets. */
export class PresetOptions {
    private readonly context: PresetOptionsContext;
    private readonly resetButton: HTMLButtonElement;
    private readonly restoreButton: HTMLButtonElement;

    constructor(container: HTMLElement, context: PresetOptionsContext) {
        this.context = context;
        const { presets } = context;
        const section = container.createDiv({ cls: 'pem-pandoc-preset-section' });
        // eslint-disable-next-line obsidianmd/ui/sentence-case
        section.createEl('h3', { text: 'Preset Options' });
        this.renderSelect(section.createDiv({ cls: 'pem-pandoc-preset-fields' }));

        const actions = section.createDiv({ cls: 'pem-pandoc-preset-actions' });
        const draft = presets.selectedDraft();
        createTextField(actions, 'Name', draft.name, value => {
            draft.name = value;
            context.onNameChange();
        });
        this.createAction(actions, 'New preset', () => presets.addPreset());
        createButton(actions, 'Save current', () => {
            void this.saveSelected();
        });
        this.resetButton = this.createAction(actions, 'Reset current', () => presets.resetSelected());
        createButton(actions, 'Delete current', () => {
            void this.deleteSelected();
        }).disabled = !presets.canDeleteSelected();
        this.restoreButton = this.createAction(actions, 'Restore preset', () => presets.restoreSelected());
        this.updateButtons();
    }

    /** Must be called after each change of the preset. */
    updateButtons(): void {
        this.resetButton.disabled = !this.context.presets.canResetSelected();
        this.restoreButton.disabled = !this.context.presets.canRestoreSelected();
    }

    private renderSelect(container: HTMLElement): void {
        const { presets, render } = this.context;
        const field = container.createDiv({ cls: 'pem-pandoc-preset-field' });
        field.createEl('label', { text: 'Preset' });
        const select = createSelect(
            field,
            presets.visibleDrafts().map(({ id, name }) => ({ value: id, text: name })),
            { label: 'Load preset', frameClass: 'pem-pandoc-preset-select-frame' }
        );
        select.value = presets.selectedDraft().id;
        select.onchange = () => {
            presets.select(select.value);
            render();
        };
    }

    private createAction(container: HTMLElement, text: string, action: () => void): HTMLButtonElement {
        return createButton(container, text, () => {
            action();
            this.context.render();
        });
    }

    private async saveSelected(): Promise<void> {
        const { context } = this;
        const canSave = noticeErrors(context.validate());
        const profiles = canSave ? context.saveSelected() : undefined;
        context.render();
        if (!profiles) return;

        await context.writeSettings(profiles);
        new Notice('Current pandoc preset saved.');
    }

    private async deleteSelected(): Promise<void> {
        const { presets, saveDeletions, writeSettings, render } = this.context;
        const wasSaved = presets.selectedIsSaved();
        presets.deleteSelected();
        render();
        if (wasSaved && saveDeletions) await writeSettings(saveDeletions());
    }
}

/** Tells the user if there are errors, and returns whether there are none. */
export function noticeErrors(issues: ValidationIssue[]): boolean {
    const errors = issues.filter(issue => issue.severity === 'error');
    if (errors.length > 0) {
        new Notice(`Fix ${errors.length} Pandoc preset error(s) before saving.`);
    }
    return errors.length === 0;
}
