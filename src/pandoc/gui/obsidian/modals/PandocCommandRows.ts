import { createButton } from './controls';
import { createPandocCommandRowSlots } from './PandocCommandRowSlots';
import {
    optionHasValueControl,
    renderValueControl
} from './PandocCommandValueControls';
import {
    createEmptyOptionRow,
    findOptionSpec,
    isCoreOption,
    optionLabel,
    optionValueTypeText,
    searchOptionKeys
} from '../../../core';
import type {
    OptionField,
    OptionSpec,
    PandocOptionCatalog,
    ProfileDraft,
    ProfileOptionRow,
    TemplateVariableContext
} from '../../../core';
import type {
    PandocPathBrowser
} from './PandocPathBrowse';

const CORE_OPTION_LABELS: Partial<Record<OptionField, string>> = {
    from: 'from format',
    to: 'to format',
    output: 'output file'
};

export interface PandocCommandRowActions {
    nextOptionIndex(): number;
    getTemplateContext(): TemplateVariableContext;
    fadeVaultDir?: boolean;
    openFormatEditor(row: ProfileOptionRow, spec: OptionSpec): void;
    openOptionSearch(onChoose: (option: OptionSpec) => void): void;
    pathBrowser?: PandocPathBrowser;
    /** Draws all rows anew, after a change which moves or replaces some of them. */
    render(): void;
    /** Updates everything outside of the rows, after a change of one value. */
    onChange(): void;
}

export interface PandocCommandRowsOptions {
    onToggle?: (open: boolean) => void;
    open?: boolean;
}

export function renderPandocRows(
    container: HTMLElement,
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    actions: PandocCommandRowActions,
    options: PandocCommandRowsOptions = {}
): void {
    const section = container.createEl('details', { cls: 'pem-pandoc-option-section' });
    section.open = options.open ?? true;
    section.ontoggle = () => options.onToggle?.(section.open);
    const summary = section.createEl('summary', { cls: 'pem-pandoc-option-summary' });
    // eslint-disable-next-line obsidianmd/ui/sentence-case
    summary.createEl('h3', { text: 'Command Options' });
    const fixedLabels = fixedRowLabels(draft.optionRows, catalog);

    for (const row of draft.optionRows) {
        renderOptionRow(section, draft, row, catalog, actions, fixedLabels.get(row.id));
    }

    createButton(section, '+', () => {
        draft.optionRows.push(createEmptyOptionRow(actions.nextOptionIndex()));
        actions.render();
    }, 'Add option');
}

function renderOptionRow(
    container: HTMLElement,
    draft: ProfileDraft,
    row: ProfileOptionRow,
    catalog: PandocOptionCatalog,
    actions: PandocCommandRowActions,
    fixedLabel: string | undefined
): void {
    const slots = createPandocCommandRowSlots(container);
    let spec = findOptionSpec(catalog, row.key);
    const renderValueCells = () => {
        slots.separator.textContent = row.role === 'input' || optionHasValueControl(spec) ? ':' : '';
        slots.value.empty();
        renderValueControl(slots.value, row, spec, actions);
        slots.type.textContent = row.role === 'input' ? 'FILE' : optionValueTypeText(spec);
    };
    renderValueCells();

    if (fixedLabel) {
        slots.key.createEl('span', { cls: 'pem-pandoc-key-label', text: fixedLabel });
        return;
    }

    renderKeyInput(slots.key, row, catalog, actions, () => {
        const nextSpec = findOptionSpec(catalog, row.key);
        if (nextSpec === spec) return;
        spec = nextSpec;
        renderValueCells();
    });
    createButton(slots.actions, 'x', () => {
        draft.optionRows = draft.optionRows.filter(item => item.id !== row.id);
        actions.render();
    }, 'Remove option');
}

function renderKeyInput(
    cell: HTMLElement,
    row: ProfileOptionRow,
    catalog: PandocOptionCatalog,
    actions: PandocCommandRowActions,
    onKeyChange: () => void
): void {
    const input = cell.createEl('input', {
        type: 'text',
        cls: 'pem-pandoc-key-input',
        attr: { placeholder: '--toc' }
    });
    const suggestions = cell.createDiv({ cls: 'pem-pandoc-key-suggestions' });
    createButton(cell, '...', () => {
        actions.openOptionSearch(option => {
            row.key = option.key;
            actions.render();
        });
    }, 'Search pandoc options');
    input.value = row.key;
    input.oninput = () => {
        row.key = input.value;
        renderKeySuggestions(suggestions, row, input.value, catalog, actions);
        onKeyChange();
        actions.onChange();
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
    catalog: PandocOptionCatalog,
    actions: PandocCommandRowActions
): void {
    container.empty();
    for (const { option } of searchOptionKeys(catalog, query, 6)
        .filter(result => !isCoreOption(result.option))) {
        const button = container.createEl('button', { text: optionLabel(option) });
        button.onmousedown = event => event.preventDefault();
        button.onclick = () => {
            row.key = option.key;
            actions.render();
        };
    }
}

/** The names of the rows which every preset has. They cannot be renamed or removed. */
function fixedRowLabels(rows: ProfileOptionRow[], catalog: PandocOptionCatalog): Map<string, string> {
    const labels = new Map<string, string>();
    const seen = new Set<OptionField>();

    for (const row of rows) {
        if (row.role === 'input') {
            labels.set(row.id, 'input file');
            continue;
        }
        const field = findOptionSpec(catalog, row.key)?.mapsTo;
        const label = field && CORE_OPTION_LABELS[field];
        if (!label || seen.has(field)) continue;
        labels.set(row.id, label);
        seen.add(field);
    }

    return labels;
}
