import { Menu, Notice } from 'obsidian';

import { createButton, createInput, createSelect } from '../modals/controls';
import { noticeErrors } from '../modals/noticeErrors';
import { focusedIn } from '../modals/ownWindow';
import { createIcon, createIconButton } from './elements';
import { showMenuBelow } from './fileTypeTiles';
import type { PandocPresetManager, ProfileDraft } from '../../../core';
import type { ExportDialog, ExportDialogPart } from './dialog';

type PresetForm = 'saveAs' | 'rename';

/**
 * Chooses and saves the presets of a file type. It is hidden as long as there is only the built-in one
 * without changes, as people who export for the first time do not need to know about presets.
 */
export class PresetBar implements ExportDialogPart {
    private readonly container: HTMLElement;
    private readonly dialog: ExportDialog;
    private form?: PresetForm;
    private shown = '';

    constructor(parent: HTMLElement, dialog: ExportDialog) {
        this.container = parent.createDiv({ cls: 'pem-export-presets' });
        this.dialog = dialog;
        this.update();
    }

    update(): void {
        const { presets } = this;
        const drafts = this.drafts();
        const state = JSON.stringify([
            this.form, presets.selectedDraft().id, drafts.map(({ id, name }) => [id, name]), presets.selectedIsSaved(),
            presets.canResetSelected(), presets.canRestoreSelected(), presets.selectedIsOriginal()
        ]);
        // A button or a field which is used now should stay.
        if (state === this.shown) return;
        this.shown = state;
        const hadFocus = focusedIn(this.container) !== null;
        this.render(drafts);
        if (hadFocus && !this.form) this.container.querySelector<HTMLElement>('select, button')?.focus();
    }

    private render(drafts: ProfileDraft[]): void {
        const { container, presets } = this;
        container.empty();
        if (this.form) {
            this.renderForm(this.form);
            return;
        }
        const isSimple = drafts.length === 1 && presets.selectedIsOriginal();
        container.classList.toggle('is-empty', isSimple && !presets.canResetSelected());
        if (!isSimple) {
            this.renderPresets(drafts);
        } else if (presets.canResetSelected()) {
            this.renderMark('Changed');
            createButton(container, 'Undo changes', () => this.undo()).addClass('pem-export-text-button');
            createButton(container, 'Save as preset…', () => this.openForm('saveAs')).addClass('pem-export-text-button');
        }
    }

    private renderPresets(drafts: ProfileDraft[]): void {
        const { container, presets } = this;
        const { controller, render } = this.dialog;
        container.createSpan({ text: 'Preset' });
        const select = createSelect(
            container,
            drafts.map(draft => ({ value: draft.id, text: draft.name.trim() || 'Without a name' })),
            { label: 'Preset' }
        );
        select.value = presets.selectedDraft().id;
        select.onchange = () => {
            controller.selectPreset(select.value);
            render();
        };
        if (presets.canResetSelected() || !presets.selectedIsSaved()) {
            this.renderMark('Not saved');
            createButton(container, 'Save', () => void this.save()).addClass('pem-export-text-button');
        }
        const menuButton = createIconButton(container, 'more-vertical', 'Preset actions', () => this.showActions(menuButton));
        menuButton.setAttribute('aria-haspopup', 'menu');
    }

    private renderMark(text: string): void {
        const mark = this.container.createSpan({ cls: 'pem-export-preset-mark' });
        createIcon(mark, 'dot');
        mark.createSpan({ text });
    }

    private showActions(button: HTMLElement): void {
        const { presets } = this;
        const menu = new Menu();
        const add = (title: string, icon: string, isPossible: boolean, onClick: () => void) =>
            menu.addItem(item => item.setTitle(title).setIcon(icon).setDisabled(!isPossible).onClick(onClick));
        const isChanged = presets.canResetSelected();

        add('Save changes', 'save', isChanged || !presets.selectedIsSaved(), () => void this.save());
        add('Undo changes', 'undo-2', isChanged, () => this.undo());
        menu.addSeparator();
        add('Save as new preset…', 'plus', true, () => this.openForm('saveAs'));
        add('Rename…', 'pencil', true, () => this.openForm('rename'));
        add('Duplicate', 'copy', true, () => void this.duplicate());
        add('Delete', 'trash-2', presets.canDeleteSelected(), () => void this.delete());
        if (presets.selectedIsBuiltIn()) {
            add('Restore built-in version', 'rotate-ccw', presets.canRestoreSelected(), () => {
                presets.restoreSelected();
                this.dialog.render();
            });
        }
        menu.addSeparator();
        add('Manage presets…', 'settings', true, this.dialog.managePresets);
        showMenuBelow(menu, button);
    }

    private openForm(form: PresetForm): void {
        this.form = form;
        this.update();
        const name = this.container.querySelector('input');
        name?.focus();
        name?.select();
    }

    private renderForm(form: PresetForm): void {
        const { container, presets } = this;
        const isNew = form === 'saveAs';
        const label = isNew ? 'Name of the new preset' : 'Name of the preset';
        const submit = async () => {
            if (!name.value.trim()) {
                name.focus();
                return;
            }
            const isDone = await (isNew ? this.saveAs(name.value) : this.rename(name.value));
            if (isDone) close();
        };
        const close = () => {
            this.form = undefined;
            this.dialog.render();
        };
        container.classList.remove('is-empty');
        const name = createInput(
            container, isNew ? '' : presets.selectedDraft().name, () => undefined, 'text', 'For example Lab report'
        );
        name.setAttribute('aria-label', label);
        name.onkeydown = event => {
            if (event.key === 'Enter' && !event.isComposing) void submit();
            if (event.key !== 'Escape') return;
            // Escape would also close the dialog.
            event.stopPropagation();
            event.preventDefault();
            close();
        };
        createButton(container, 'Save', () => void submit()).addClass('mod-cta');
        createButton(container, 'Cancel', close);
    }

    private undo(): void {
        this.presets.resetSelected();
        this.dialog.render();
    }

    private async save(): Promise<boolean> {
        const { controller, catalog, render } = this.dialog;
        if (!noticeErrors(controller.presetIssues())) return false;
        const { name } = this.presets.selectedDraft();
        await this.dialog.writePresets(this.presets.saveSelected(catalog));
        new Notice(`Saved the preset “${name}”.`);
        render();
        return true;
    }

    private async saveAs(name: string): Promise<boolean> {
        const { controller } = this.dialog;
        if (!noticeErrors(controller.presetIssues())) return false;
        this.presets.moveChangesToCopy(name);
        controller.selectPreset(this.presets.selectedDraft().id);
        return this.save();
    }

    private async rename(name: string): Promise<boolean> {
        const { presets } = this;
        const isSaved = presets.selectedIsSaved();
        const isSame = name.trim() === presets.selectedDraft().name;
        if (!isSame) presets.renameSelected(name);
        if (!isSame && isSaved) await this.dialog.writePresets(presets.savedProfiles());
        return true;
    }

    private async duplicate(): Promise<void> {
        // A copy which cannot be saved would be selected, with the options of the other one still on the screen.
        if (!noticeErrors(this.dialog.controller.presetIssues())) return;
        this.presets.copySelected(`${this.presets.selectedDraft().name} copy`);
        this.dialog.controller.selectPreset(this.presets.selectedDraft().id);
        await this.save();
    }

    private async delete(): Promise<void> {
        const { presets } = this;
        const { controller, render } = this.dialog;
        const typeId = controller.fileType().id;
        if (!await this.dialog.confirmDeletion()) return;
        const wasSaved = presets.selectedIsSaved();
        presets.deleteSelected();
        controller.selectType(typeId);
        render();
        if (wasSaved) await this.dialog.writePresets(presets.saveDeletions());
    }

    /** The presets of the file type. */
    private drafts(): ProfileDraft[] {
        const { controller } = this.dialog;
        return controller.presetsOfType(controller.fileType().id);
    }

    private get presets(): PandocPresetManager {
        return this.dialog.controller.presets;
    }
}
