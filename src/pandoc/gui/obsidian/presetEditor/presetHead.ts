import { Menu } from 'obsidian';

import { createInput } from '../modals/controls';
import { createIcon, createIconButton } from '../exportDialog/elements';
import { showMenuBelow } from '../exportDialog/fileTypeTiles';
import { nameOfType } from './presetList';
import type { PandocExportController } from '../../../core';
import type { ExportDialogPart } from '../exportDialog/dialog';

export interface PresetHeadConfig {
    controller: PandocExportController;
    /** Updates everything after a change of the name. */
    onChange: () => void;
    /** Draws everything anew after a change of the whole preset, or for another one. */
    render: (isNew?: boolean) => void;
    onDelete: () => void;
}

/** The name of the selected preset, and what can be done with it. */
export class PresetHead implements ExportDialogPart {
    private readonly config: PresetHeadConfig;
    private readonly nameInput: HTMLInputElement;
    private readonly typeEl: HTMLElement;
    private readonly markEl: HTMLElement;

    constructor(parent: HTMLElement, config: PresetHeadConfig) {
        this.config = config;
        const { controller, onChange } = config;
        const container = parent.createDiv({ cls: 'pem-preset-head' });
        this.nameInput = createInput(container, '', name => {
            controller.presets.selectedDraft().name = name;
            onChange();
        }, 'text', 'Name of the preset');
        this.nameInput.setAttribute('aria-label', 'Name of the preset');
        this.nameInput.spellcheck = false;
        this.typeEl = container.createSpan({ cls: 'pem-preset-type' });
        this.markEl = container.createSpan({ cls: 'pem-export-preset-mark' });
        createIcon(this.markEl, 'dot');
        this.markEl.createSpan({ text: 'Not saved' });
        const menuButton = createIconButton(container, 'more-vertical', 'Preset actions', () => this.showActions(menuButton));
        menuButton.setAttribute('aria-haspopup', 'menu');
        this.update();
    }

    update(): void {
        const { controller } = this.config;
        const { id, name } = controller.presets.selectedDraft();
        if (this.nameInput.value !== name) this.nameInput.value = name;
        this.typeEl.setText(name.trim() ? nameOfType(controller.fileType(), name) : controller.fileType().name);
        this.markEl.classList.toggle('is-hidden', !controller.presets.isUnsaved(id));
    }

    /** For a new preset, so that the user can type its name at once. */
    selectName(): void {
        this.nameInput.focus();
        this.nameInput.select();
    }

    private showActions(button: HTMLElement): void {
        const { controller: { presets }, onDelete, render } = this.config;
        const menu = new Menu();
        const add = (title: string, icon: string, isPossible: boolean, onClick: () => void) =>
            menu.addItem(item => item.setTitle(title).setIcon(icon).setDisabled(!isPossible).onClick(onClick));

        add('Undo changes', 'undo-2', presets.canResetSelected(), () => {
            presets.resetSelected();
            render();
        });
        if (presets.selectedIsBuiltIn()) {
            add('Restore built-in version', 'rotate-ccw', presets.canRestoreSelected(), () => {
                presets.restoreSelected();
                render();
            });
        }
        menu.addSeparator();
        add('Duplicate', 'copy', true, () => {
            presets.copySelected(`${presets.selectedDraft().name.trim()} copy`);
            render(true);
        });
        add('Delete', 'trash-2', presets.canDeleteSelected(), onDelete);
        showMenuBelow(menu, button);
    }
}
