import { createPandocCommandRowSlots } from './PandocCommandRowSlots';
import {
    optionHasValueControl,
    renderValueControl
} from './PandocCommandValueControls';
import {
    createEmptyOptionRow,
    findOptionSpec,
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

const PROTECTED_CORE_FIELDS: OptionField[] = ['from', 'to', 'output'];

export interface PandocCommandRowActions {
    nextOptionIndex(): number;
    getTemplateContext(): TemplateVariableContext;
    fadeVaultDir?: boolean;
    openFormatEditor(row: ProfileOptionRow, spec: OptionSpec, draft: ProfileDraft): void;
    openOptionSearch(onChoose: (option: OptionSpec) => void): void;
    pathBrowser?: PandocPathBrowser;
    render(): void;
    updatePreview(draft: ProfileDraft): void;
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
    const protectedRowIds = protectedCoreRowIds(draft.optionRows, catalog);

    for (const row of draft.optionRows) {
        renderOptionRow(section, draft, row, catalog, actions, protectedRowIds);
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
    protectedRowIds: Set<string>
): void {
    const slots = createPandocCommandRowSlots(container);
    let spec = findOptionSpec(catalog, row.key);
    const renderValueCells = () => {
        slots.separator.textContent = row.role === 'input' || optionHasValueControl(spec) ? ':' : '';
        slots.value.empty();
        renderValueControl(slots.value, draft, row, spec, actions);
        slots.type.textContent = typeText(row, spec);
    };

    renderKeyCell(slots.key, row, draft, catalog, actions, protectedRowIds.has(row.id), spec, () => {
        const nextSpec = findOptionSpec(catalog, row.key);
        if (nextSpec === spec) return;
        spec = nextSpec;
        renderValueCells();
    });
    renderValueCells();
    if (isProtectedRow(row, protectedRowIds)) return;

    createButton(slots.actions, 'x', () => {
        draft.optionRows = draft.optionRows.filter(item => item.id !== row.id);
        actions.render();
    }, 'Remove option');
}

function renderKeyCell(
    cell: HTMLElement,
    row: ProfileOptionRow,
    draft: ProfileDraft,
    catalog: PandocOptionCatalog,
    actions: PandocCommandRowActions,
    protectedCoreRow: boolean,
    spec: OptionSpec | undefined,
    onKeyChange: () => void
): void {
    if (row.role === 'input') {
        // eslint-disable-next-line obsidianmd/ui/sentence-case
        cell.createEl('span', { cls: 'pem-pandoc-key-label', text: 'input file' });
        return;
    }

    if (protectedCoreRow) {
        cell.createEl('span', { cls: 'pem-pandoc-key-label', text: coreOptionLabel(spec) });
        return;
    }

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
        actions.updatePreview(draft);
    };
    input.onblur = () => {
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
        .filter(result => !isProtectedCoreOption(result.option))) {
        const button = container.createEl('button', { text: optionLabel(option) });
        button.onmousedown = event => event.preventDefault();
        button.onclick = () => {
            row.key = option.key;
            actions.render();
        };
    }
}

function createButton(
    container: HTMLElement,
    text: string,
    onClick: () => void,
    label = text
): HTMLButtonElement {
    const button = container.createEl('button', { text, attr: { 'aria-label': label } });
    button.onclick = onClick;
    return button;
}

function coreOptionLabel(spec?: OptionSpec): string {
    if (spec?.mapsTo === 'from') {
        return 'from format';
    }
    if (spec?.mapsTo === 'to') {
        return 'to format';
    }
    if (spec?.mapsTo === 'output') {
        return 'output file';
    }
    return 'built-in option';
}

function typeText(row: ProfileOptionRow, spec?: OptionSpec): string {
    if (row.role === 'input') return 'FILE';
    return optionValueTypeText(spec);
}

function isProtectedRow(row: ProfileOptionRow, protectedRowIds: Set<string>): boolean {
    return row.role === 'input' || protectedRowIds.has(row.id);
}

function protectedCoreRowIds(
    rows: ProfileOptionRow[],
    catalog: PandocOptionCatalog
): Set<string> {
    const ids = new Set<string>();
    const seen = new Set<OptionField>();

    for (const row of rows) {
        const spec = findOptionSpec(catalog, row.key);
        const field = spec?.mapsTo;
        if (!field || !isProtectedCoreField(field) || seen.has(field)) continue;
        ids.add(row.id);
        seen.add(field);
    }

    return ids;
}

function isProtectedCoreOption(option: OptionSpec): boolean {
    return Boolean(option.mapsTo && isProtectedCoreField(option.mapsTo));
}

function isProtectedCoreField(field: OptionField): boolean {
    return PROTECTED_CORE_FIELDS.includes(field);
}
