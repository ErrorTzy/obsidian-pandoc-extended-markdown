import { findOptionSpec, findSimilarOption, removeRows } from '../../../core';
import { createButton, createInput } from '../modals/controls';
import { windowOf } from '../modals/ownWindow';
import { createIconButton, setFocusKey } from './elements';
import { renderUnknownValue } from './optionValue';
import type { ProfileOptionRow } from '../../../core';
import type { ExportDialogPart, OptionsDialog } from './dialog';

export interface UnknownOptionConfig {
    dialog: OptionsDialog;
    row: ProfileOptionRow;
    id: string;
    renderList: () => void;
}

/** An option which this Pandoc does not know, perhaps because it is older than the preset. */
export class UnknownOptionView implements ExportDialogPart {
    private readonly config: UnknownOptionConfig;
    private readonly hintEl: HTMLElement;
    private shown = '';

    constructor(parent: HTMLElement, config: UnknownOptionConfig) {
        this.config = config;
        const { dialog, id, renderList, row } = config;
        const element = parent.createDiv({ cls: 'pem-export-option is-set', attr: { 'data-option': id } });
        const line = element.createDiv({ cls: 'pem-export-option-line' });
        const key = createInput(line.createDiv({ cls: 'pem-export-option-key' }), row.key, value => {
            row.key = value;
            dialog.onChange();
        });
        key.setAttribute('aria-label', 'Option');
        setFocusKey(key, `key ${id}`);
        // While it is typed, the option should not move to its category.
        key.onchange = () => {
            if (!row.key.trim() || findOptionSpec(dialog.catalog, row.key)) windowOf(key).setTimeout(renderList);
        };
        const value = line.createDiv({ cls: 'pem-export-option-value' });
        setFocusKey(value, `value ${id}`);
        renderUnknownValue(value, row, dialog);
        createIconButton(line.createDiv({ cls: 'pem-export-option-actions' }), 'trash-2', `Remove ${row.key}`, () => {
            removeRows(dialog.controller.presets.selectedDraft(), [row]);
            dialog.onChange();
            renderList();
        });
        this.hintEl = element.createDiv({ cls: 'pem-export-option-problems' });
        this.update();
    }

    update(): void {
        const { dialog, renderList, row } = this.config;
        const similar = findSimilarOption(dialog.entries, row.key);
        if (this.shown === (similar?.option ?? '')) return;
        this.shown = similar?.option ?? '';
        this.hintEl.empty();
        if (!similar) return;
        this.hintEl.createSpan({ text: `Did you mean “${similar.name}”? ` });
        createButton(this.hintEl, `Use ${similar.option}`, () => {
            row.key = similar.option;
            dialog.onChange();
            renderList();
        }).addClass('pem-export-text-button');
    }
}
