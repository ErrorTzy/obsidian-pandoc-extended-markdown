import { createButton, createInput, createSelect } from './controls';
import { addBrowseButton, browseKindForValue } from './PandocPathBrowse';
import { createTemplateValueInput } from './PandocTemplateValueInput';
import {
    basename,
    dirname,
    joinPath,
    looksLikePathValue,
    looksLikeUrlValue,
    resolvePandocValueWidget
} from '../../../core';
import type { PandocCommandRowActions } from './PandocCommandRows';
import type {
    OptionValueAlternative,
    OptionSpec,
    ProfileOptionRow
} from '../../../core';

/**
 * The type which the user chose for the value of an option like `--syntax-highlighting`, which takes
 * several. It is not a field of the row: that would count as an unsaved change of the preset.
 */
const chosenAlternatives = new WeakMap<ProfileOptionRow, OptionValueAlternative['id']>();

interface ValueWidget {
    row: ProfileOptionRow;
    spec: OptionSpec | undefined;
    /** What the value is: the option itself, or one of the types which it takes. */
    source: OptionSpec | OptionValueAlternative | undefined;
    actions: PandocCommandRowActions;
    onInput: (value: string) => void;
}

export function optionHasValueControl(spec: OptionSpec | undefined): boolean {
    return resolvePandocValueWidget(spec).widgetType !== 'noneWidget' || Boolean(hybridAlternatives(spec));
}

export function renderValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    spec: OptionSpec | undefined,
    actions: PandocCommandRowActions
): void {
    const alternatives = hybridAlternatives(spec);
    if (spec && alternatives) {
        renderHybridValueControl(container, row, spec, alternatives, actions);
        return;
    }

    renderValueWidget(container, {
        row,
        spec,
        source: spec,
        actions,
        onInput: value => {
            row.value = value;
            actions.onChange();
        }
    });
}

function renderHybridValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    spec: OptionSpec,
    alternatives: OptionValueAlternative[],
    actions: PandocCommandRowActions
): void {
    const selected = selectedAlternative(row, spec, alternatives);
    const typeSelect = createSelect(
        container,
        alternatives.map(({ id, label }) => ({ value: id, text: label })),
        { frameClass: 'pem-pandoc-value-type-select-frame' }
    );
    typeSelect.addClass('pem-pandoc-value-type-select');
    typeSelect.value = selected.id;
    typeSelect.onchange = () => {
        const next = alternatives.find(alternative => alternative.id === typeSelect.value) ?? alternatives[0];
        chosenAlternatives.set(row, next.id);
        if (!valueBelongsToAlternative(row.value, next, alternatives)) row.value = '';
        actions.render();
        actions.onChange();
    };

    renderValueWidget(container.createDiv({ cls: 'pem-pandoc-hybrid-value' }), {
        row,
        spec,
        source: selected,
        actions,
        onInput: value => {
            row.value = value;
            chosenAlternatives.set(row, selected.id);
            actions.onChange();
        }
    });
}

function renderValueWidget(container: HTMLElement, widget: ValueWidget): void {
    const { row, spec, source, actions, onInput } = widget;
    const route = resolvePandocValueWidget(source);

    switch (route.widgetType) {
        case 'noneWidget':
            return;
        case 'numberWidget':
            createInput(container, row.value, onInput, 'number', route.placeholder);
            return;
        case 'selectWidget':
            renderValueSelect(container, widget, route.placeholder);
            return;
        case 'keyValueWidget':
            renderKeyValueControl(container, row.value, route.separator ?? '=', onInput);
            return;
        case 'outputFileWidget':
            renderOutputFileControl(container, widget);
            return;
        case 'formatWidget':
            createRowInput(container, widget, route.placeholder);
            createButton(container, '...', () => {
                if (spec) actions.openFormatEditor(row, spec);
            }, 'Edit pandoc format');
            return;
        default: {
            const input = createRowInput(container, widget, route.placeholder);
            const browseKind = browseKindForValue(source?.valueKind);
            if (browseKind) addBrowseButton(container, browseKind, input, onInput, actions.pathBrowser);
        }
    }
}

function createRowInput(
    container: HTMLElement,
    { row, actions, onInput }: ValueWidget,
    placeholder: string
): HTMLInputElement {
    return createTemplateValueInput(container, {
        placeholder,
        getValue: () => row.value,
        onInput,
        getTemplateContext: () => actions.getTemplateContext(),
        fadeVaultDir: actions.fadeVaultDir
    });
}

function renderValueSelect(
    container: HTMLElement,
    { row, source, onInput }: ValueWidget,
    placeholder: string
): void {
    if (!source?.values?.length) {
        createInput(container, row.value, onInput, 'text', placeholder);
        return;
    }

    const select = createSelect(container, source.values.map(value => ({ value, text: value })));
    select.value = row.value;
    select.onchange = () => onInput(select.value);
}

function renderKeyValueControl(
    container: HTMLElement,
    value: string,
    separator: string,
    onInput: (value: string) => void
): void {
    const control = container.createDiv({ cls: 'pem-pandoc-key-value-control' });
    const pair = splitKeyValue(value, separator);
    const update = () => onInput(joinKeyValue(keyInput.value, valueInput.value, separator));
    const keyInput = createInput(control, pair.key, update, 'text', 'key');
    control.createEl('span', { cls: 'pem-pandoc-key-value-separator', text: separator });
    const valueInput = createInput(control, pair.value, update, 'text', 'value');
}

/** Shows the path of the output file as a folder and a file name, which are joined on every change. */
function renderOutputFileControl(container: HTMLElement, { row, actions, onInput }: ValueWidget): void {
    const control = container.createDiv({ cls: 'pem-pandoc-output-file-control' });
    const parts = splitOutputFileValue(row.value);
    const createPart = (part: 'folder' | 'fileName', cls: string, placeholder: string) => {
        const slot = control.createDiv({
            cls: `pem-pandoc-output-file-part pem-pandoc-output-${cls}-part`
        });
        const input = createTemplateValueInput(slot, {
            placeholder,
            getValue: () => parts[part],
            onInput: value => setPart(part, value),
            getTemplateContext: () => actions.getTemplateContext(),
            fadeVaultDir: actions.fadeVaultDir
        });
        input.addClass(`pem-pandoc-output-${cls}-input`);
        return input;
    };
    const setPart = (part: 'folder' | 'fileName', value: string) => {
        parts[part] = value;
        onInput(joinOutputFileValue(parts.folder, parts.fileName));
    };

    const folderInput = createPart('folder', 'folder', 'Folder');
    addBrowseButton(control, 'folder', folderInput, folder => setPart('folder', folder), actions.pathBrowser);
    createPart('fileName', 'file-name', 'File name');
}

function splitOutputFileValue(value: string): { folder: string; fileName: string } {
    const trimmed = value.trim();
    if (!trimmed || trimmed === '-') return { folder: '', fileName: trimmed };

    return {
        folder: dirname(trimmed),
        fileName: basename(trimmed)
    };
}

function joinOutputFileValue(folder: string, fileName: string): string {
    const trimmedFolder = folder.trim();
    const trimmedFileName = fileName.trim();
    if (!trimmedFolder) return trimmedFileName;
    if (!trimmedFileName) return trimmedFolder;
    return joinPath(trimmedFolder, trimmedFileName);
}

function splitKeyValue(value: string, separator: string): { key: string; value: string } {
    const index = value.indexOf(separator);
    if (index < 0) return { key: value, value: '' };
    return {
        key: value.slice(0, index),
        value: value.slice(index + 1)
    };
}

function joinKeyValue(key: string, value: string, separator: string): string {
    if (!value && !key.includes(separator)) return key;
    return `${key}${separator}${value}`;
}

/** The types to choose from, for options which take more than one. */
function hybridAlternatives(spec: OptionSpec | undefined): OptionValueAlternative[] | undefined {
    const alternatives = spec?.valueAlternatives?.filter(alternative =>
        alternative.valueKind !== 'enum' || alternative.values?.length);
    return alternatives && alternatives.length > 1 ? alternatives : undefined;
}

/**
 * The type to edit the value with. A value which is in none of the lists gets a text field, also where
 * `validateProfileDraft` calls it an unknown enum value: a dropdown could not show it.
 */
function selectedAlternative(
    row: ProfileOptionRow,
    spec: OptionSpec,
    alternatives: OptionValueAlternative[]
): OptionValueAlternative {
    const { value } = row;
    const belongs = (alternative: OptionValueAlternative) =>
        valueBelongsToAlternative(value, alternative, alternatives);
    const chosen = alternatives.find(alternative => alternative.id === chosenAlternatives.get(row));
    if (chosen && belongs(chosen)) return chosen;

    const listed = alternatives.find(alternative => alternative.values?.includes(value));
    if (listed) return listed;

    if (value) {
        const freeText = alternatives.filter(isFreeTextAlternative);
        const paths = alternatives.filter(alternative =>
            resolvePandocValueWidget(alternative).widgetType === 'pathWidget');
        const editable = freeText.find(belongs) ?? paths.find(belongs) ?? freeText[0] ?? paths[0];
        if (editable) return editable;
    }

    return alternatives.find(alternative => alternative.valueKind === spec.valueKind) ?? alternatives[0];
}

function valueBelongsToAlternative(
    value: string,
    alternative: OptionValueAlternative,
    alternatives: OptionValueAlternative[]
): boolean {
    const route = resolvePandocValueWidget(alternative);
    if (!value) return true;
    if (route.widgetType === 'noneWidget') return false;
    if (alternative.values) return alternative.values.includes(value);
    if (alternatives.some(item => item.values?.includes(value))) return false;
    if (alternative.id === 'URL') return looksLikeUrlValue(value);
    if (route.widgetType === 'numberWidget') return !Number.isNaN(Number(value));
    if (route.widgetType === 'keyValueWidget') return true;
    if (route.widgetType === 'keyWidget') return !knownKeyValueSeparators(alternatives)
        .some(separator => value.includes(separator));
    if (route.widgetType === 'pathWidget') return looksLikePathValue(value);
    return true;
}

function isFreeTextAlternative(alternative: OptionValueAlternative): boolean {
    return !['noneWidget', 'selectWidget', 'pathWidget']
        .includes(resolvePandocValueWidget(alternative).widgetType);
}

function knownKeyValueSeparators(alternatives: OptionValueAlternative[]): string[] {
    return alternatives
        .map(alternative => resolvePandocValueWidget(alternative).separator)
        .filter((separator): separator is string => Boolean(separator));
}
