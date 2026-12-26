import { Menu } from 'obsidian';

import { groupFileTypes } from '../../../core';
import { createButton } from '../modals/controls';
import { createIcon, keepFocus, setFocusKey } from '../exportDialog/elements';
import { showMenuBelow } from '../exportDialog/fileTypeTiles';
import type { FileType, PandocExportController, PandocPresetManager, ProfileDraft } from '../../../core';
import type { ExportDialogPart } from '../exportDialog/dialog';

/** The type of file, unless the name of the preset or its heading already says it. */
export function nameOfType({ id, name }: FileType, presetName: string): string {
    return id === 'custom' || name.toLowerCase().includes(presetName.trim().toLowerCase()) ? '' : name;
}

export interface PresetListConfig {
    controller: PandocExportController;
    /** Is called when another preset is selected. A new one has no name yet. */
    onSelect: (isNew?: boolean) => void;
}

interface PresetGroup {
    name: string;
    presets: Array<{ draft: ProfileDraft; type: FileType; isDeleted: boolean }>;
}

/** All presets by their type of file, under the same names and icons as in the export dialog. */
export class PresetList implements ExportDialogPart {
    private readonly config: PresetListConfig;
    private readonly listEl: HTMLElement;
    private readonly restoreButton: HTMLElement;
    private shown = '';

    constructor(parent: HTMLElement, config: PresetListConfig) {
        this.config = config;
        const container = parent.createEl('nav', { cls: 'pem-preset-list', attr: { 'aria-label': 'Presets' } });
        const addButton = container.createEl('button', { cls: 'pem-preset-add', attr: { 'aria-haspopup': 'menu' } });
        createIcon(addButton, 'plus');
        addButton.createSpan({ text: 'New preset' });
        createIcon(addButton, 'chevron-down', 'pem-export-chevron');
        addButton.onclick = () => this.showTypes(addButton);
        this.listEl = container.createDiv({ cls: 'pem-preset-rows' });
        this.restoreButton = createButton(container, 'Bring back built-in presets', () => {
            this.presets.addBuiltIns();
            config.onSelect();
        });
        this.restoreButton.addClass('pem-export-text-button');
        this.update();
    }

    update(): void {
        const { presets } = this;
        const groups = this.groups();
        const state = JSON.stringify([presets.selectedDraft().id, groups.map(({ name, presets: items }) =>
            [name, items.map(({ draft, isDeleted, type }) =>
                [draft.id, draft.name, type.id, isDeleted, presets.isUnsaved(draft.id)])])]);
        if (state === this.shown) return;
        this.shown = state;
        this.restoreButton.classList.toggle('is-hidden', !presets.canAddBuiltIns());
        const { scrollTop } = this.listEl;
        keepFocus(this.listEl, () => {
            this.listEl.empty();
            for (const group of groups) this.renderGroup(group);
        });
        this.listEl.scrollTop = scrollTop;
        this.listEl.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }

    /** Deletes the selected preset once the changes are saved, and selects the next one in the list. */
    deleteSelected(): void {
        const { presets } = this;
        const ids = this.groups().flatMap(({ presets: items }) => items)
            .filter(({ isDeleted }) => !isDeleted).map(({ draft }) => draft.id);
        const index = ids.indexOf(presets.selectedDraft().id);
        if (!presets.deleteSelected()) return;
        presets.select(ids[index + 1] ?? ids[index - 1]);
        this.config.onSelect();
    }

    private groups(): PresetGroup[] {
        const { controller } = this.config;
        const items = [
            ...this.presets.visibleDrafts().map(draft => ({ draft, isDeleted: false })),
            ...this.presets.deletedDrafts().map(draft => ({ draft, isDeleted: true }))
        ].map(item => ({ ...item, type: controller.typeOf(item.draft) }));
        return groupFileTypes(items.map(({ type }) => type))
            .map(({ name, types }) => ({
                name,
                presets: types.flatMap(({ id }) => items.filter(({ type }) => type.id === id))
            }))
            .filter(({ presets }) => presets.length > 0);
    }

    private renderGroup({ name, presets }: PresetGroup): void {
        this.listEl.createEl('h3', { cls: 'pem-export-heading', text: name });
        for (const { draft, isDeleted, type } of presets) {
            if (isDeleted) this.renderDeleted(draft, type);
            else this.renderPreset(draft, type);
        }
    }

    private renderPreset(draft: ProfileDraft, type: FileType): void {
        const row = this.listEl.createEl('button', { cls: 'pem-preset-row', attr: { 'data-preset': draft.id } });
        setFocusKey(row, draft.id);
        row.setAttribute('aria-current', String(draft.id === this.presets.selectedDraft().id));
        this.renderName(row, draft, type);
        if (this.presets.isUnsaved(draft.id)) {
            const mark = row.createSpan({ cls: 'pem-preset-mark', attr: { 'aria-label': 'Not saved', role: 'img' } });
            createIcon(mark, 'dot');
        }
        row.onclick = () => {
            this.config.controller.selectPreset(draft.id);
            this.config.onSelect();
        };
    }

    private renderDeleted(draft: ProfileDraft, type: FileType): void {
        const row = this.listEl.createDiv({ cls: 'pem-preset-row is-deleted', attr: { 'data-preset': draft.id } });
        this.renderName(row, draft, type);
        createButton(row, 'Undo', () => {
            this.presets.undelete(draft.id);
            this.config.onSelect();
        }, `Keep ${draft.name}`).addClass('pem-export-text-button');
    }

    private renderName(row: HTMLElement, draft: ProfileDraft, type: FileType): void {
        const name = draft.name.trim() || 'Without a name';
        createIcon(row, type.icon);
        row.createSpan({ cls: 'pem-preset-name', text: name });
        const typeName = nameOfType(type, name);
        if (typeName) row.createSpan({ cls: 'pem-preset-type', text: typeName });
    }

    private showTypes(button: HTMLElement): void {
        const menu = new Menu();
        for (const { name, types } of groupFileTypes()) {
            menu.addItem(item => item.setTitle(name).setIsLabel(true));
            for (const { builtInId, icon, name: title } of types) {
                if (!builtInId) continue;
                menu.addItem(item => item.setTitle(title).setIcon(icon).onClick(() => {
                    this.presets.addPreset(builtInId);
                    this.config.onSelect(true);
                }));
            }
        }
        showMenuBelow(menu, button);
    }

    private get presets(): PandocPresetManager {
        return this.config.controller.presets;
    }
}
