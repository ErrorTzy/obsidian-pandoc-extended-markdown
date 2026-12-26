import type { BrowseKind } from './PandocPathBrowse';
import type { App } from 'obsidian';

import { createButton } from './controls';
import { optionHasValueControl, renderValueControl } from './PandocCommandValueControls';
import { PandocOptionSearchModal } from './PandocOptionSearchModal';
import {
    addEmptyOptionRow,
    findOptionSpec,
    isCoreOption,
    optionLabel,
    optionValueTypeText,
    searchOptionKeys
} from '../../../core';
import type {
    OptionField,
    PandocDesktopPort,
    PandocOptionCatalog,
    ProfileDraft,
    ProfileOptionRow,
    TemplateVariableContext
} from '../../../core';

const CORE_OPTION_LABELS: Partial<Record<OptionField, string>> = {
    from: 'from format',
    to: 'to format',
    output: 'output file'
};

/** The dialog which shows the rows. */
export interface PandocCommandRowsHost {
    app: App;
    catalog: PandocOptionCatalog;
    desktop: Pick<PandocDesktopPort, 'chooseFile' | 'chooseFolder'>;
    getTemplateContext(): TemplateVariableContext;
    fadeVaultDir?: boolean;
    /** What an empty field says, instead of the type of the value. */
    unsetText?: string;
    /** Whether fields have their tools inside, and one control for all types of a value. */
    hasFieldTools?: boolean;
    /** What to browse for if the option does not say it, as it takes more than paths. */
    browse?: BrowseKind;
    /** Draws the dialog anew, after a change of more than one value. */
    render: () => void;
    /** Updates everything outside of the rows, after a change of one value. */
    onChange: () => void;
}

export interface PandocCommandRowsOptions {
    onToggle?: (open: boolean) => void;
    open?: boolean;
}

export function renderPandocRows(
    container: HTMLElement,
    draft: ProfileDraft,
    host: PandocCommandRowsHost,
    options: PandocCommandRowsOptions = {}
): void {
    const section = container.createEl('details', { cls: 'pem-pandoc-option-section' });
    section.open = options.open ?? true;
    section.ontoggle = () => options.onToggle?.(section.open);
    const summary = section.createEl('summary', { cls: 'pem-pandoc-option-summary' });
    summary.createEl('h3', { text: 'Command Options' });
    const fixedLabels = fixedRowLabels(draft.optionRows, host.catalog);

    for (const row of draft.optionRows) {
        renderOptionRow(section, draft, row, host, fixedLabels.get(row));
    }

    createButton(section, '+', () => {
        addEmptyOptionRow(draft);
        host.render();
    }, 'Add option');
}

function renderOptionRow(
    container: HTMLElement,
    draft: ProfileDraft,
    row: ProfileOptionRow,
    host: PandocCommandRowsHost,
    fixedLabel: string | undefined
): void {
    const slots = createRowSlots(container);
    let spec = findOptionSpec(host.catalog, row.key);
    const renderValueCells = () => {
        slots.separator.textContent = row.role === 'input' || optionHasValueControl(spec) ? ':' : '';
        slots.value.empty();
        renderValueControl(slots.value, row, spec, host);
        slots.type.textContent = row.role === 'input' ? 'FILE' : optionValueTypeText(spec);
    };
    renderValueCells();

    if (fixedLabel) {
        slots.key.createEl('span', { cls: 'pem-pandoc-key-label', text: fixedLabel });
        return;
    }

    renderKeyInput(slots.key, row, host, () => {
        const nextSpec = findOptionSpec(host.catalog, row.key);
        if (nextSpec === spec) return;
        spec = nextSpec;
        renderValueCells();
    });
    createButton(slots.actions, 'x', () => {
        draft.optionRows = draft.optionRows.filter(item => item !== row);
        host.render();
    }, 'Remove option');
}

function renderKeyInput(
    cell: HTMLElement,
    row: ProfileOptionRow,
    host: PandocCommandRowsHost,
    onKeyChange: () => void
): void {
    const input = cell.createEl('input', {
        type: 'text',
        cls: 'pem-pandoc-key-input',
        attr: { placeholder: '--toc' }
    });
    const suggestions = cell.createDiv({ cls: 'pem-pandoc-key-suggestions' });
    createButton(cell, '...', () => {
        new PandocOptionSearchModal(host.app, host.catalog, option => {
            row.key = option.key;
            host.render();
        }).open();
    }, 'Search pandoc options');
    input.value = row.key;
    input.oninput = () => {
        row.key = input.value;
        renderKeySuggestions(suggestions, row, input.value, host);
        onKeyChange();
        host.onChange();
    };
    input.onblur = () => {
        // The click on a suggestion comes after the blur.
        window.setTimeout(() => suggestions.empty(), 120);
    };
}

function renderKeySuggestions(
    container: HTMLElement,
    row: ProfileOptionRow,
    query: string,
    host: PandocCommandRowsHost
): void {
    container.empty();
    for (const { option } of searchOptionKeys(host.catalog, query, 6)
        .filter(result => !isCoreOption(result.option))) {
        const button = container.createEl('button', { text: optionLabel(option) });
        button.onmousedown = event => event.preventDefault();
        button.onclick = () => {
            row.key = option.key;
            host.render();
        };
    }
}

function createRowSlots(container: HTMLElement) {
    const row = container.createDiv({ cls: 'pem-pandoc-builder-row' });
    return {
        key: row.createDiv({ cls: 'pem-pandoc-key-cell' }),
        separator: row.createEl('span', { cls: 'pem-pandoc-row-separator' }),
        value: row.createDiv({ cls: 'pem-pandoc-value-cell' }),
        type: row.createEl('span', { cls: 'pem-pandoc-row-type' }),
        actions: row.createDiv({ cls: 'pem-pandoc-row-actions' })
    };
}

/** The names of the rows which every preset has. They cannot be renamed or removed. */
function fixedRowLabels(rows: ProfileOptionRow[], catalog: PandocOptionCatalog): Map<ProfileOptionRow, string> {
    const labels = new Map<ProfileOptionRow, string>();
    const seen = new Set<OptionField>();

    for (const row of rows) {
        if (row.role === 'input') {
            labels.set(row, 'input file');
            continue;
        }
        const field = findOptionSpec(catalog, row.key)?.mapsTo;
        const label = field && CORE_OPTION_LABELS[field];
        if (!label || seen.has(field)) continue;
        labels.set(row, label);
        seen.add(field);
    }

    return labels;
}
