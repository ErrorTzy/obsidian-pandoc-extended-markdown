import { createButton, createInput, createSelect } from './controls';
import { PandocFormatEditorModal } from './PandocFormatEditorModal';
import { addFieldTools } from './fieldTools';
import { addBrowseButton, browseKindForValue } from './PandocPathBrowse';
import { createTemplateValueInput } from './PandocTemplateValueInput';
import {
    basename,
    dirname,
    joinPath,
    looksLikePathValue,
    looksLikeUrlValue,
    namesOutputFile,
    resolvePandocValueWidget
} from '../../../core';
import type { PandocCommandRowsHost } from './PandocCommandRows';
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

/** Is no value of any option. */
const CHOOSE_FILE = 'choose a file';

interface EditedValue {
    row: ProfileOptionRow;
    spec: OptionSpec | undefined;
    /** What the value is: the option itself, or one of the types which it takes. */
    source: OptionSpec | OptionValueAlternative | undefined;
    host: PandocCommandRowsHost;
    onInput: (value: string) => void;
}

export function optionHasValueControl(spec: OptionSpec | undefined): boolean {
    return resolvePandocValueWidget(spec).type !== 'noneWidget' || Boolean(hybridAlternatives(spec));
}

export function renderValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    spec: OptionSpec | undefined,
    host: PandocCommandRowsHost
): void {
    const alternatives = hybridAlternatives(spec);
    if (alternatives && host.hasFieldTools) {
        renderMergedValueControl(container, row, alternatives, host);
        return;
    }
    if (spec && alternatives) {
        renderHybridValueControl(container, row, spec, alternatives, host);
        return;
    }

    renderValueWidget(container, {
        row,
        spec,
        source: spec,
        host,
        onInput: value => {
            row.value = value;
            host.onChange();
        }
    });
}

function renderHybridValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    spec: OptionSpec,
    alternatives: OptionValueAlternative[],
    host: PandocCommandRowsHost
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
        host.render();
    };

    renderValueWidget(container.createDiv({ cls: 'pem-pandoc-hybrid-value' }), {
        row,
        spec,
        source: selected,
        host,
        onInput: value => {
            row.value = value;
            chosenAlternatives.set(row, selected.id);
            host.onChange();
        }
    });
}

/** One control for all types: a list if there are known values, and else a field which takes any text. */
function renderMergedValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    alternatives: OptionValueAlternative[],
    host: PandocCommandRowsHost
): void {
    const values = alternatives.flatMap(alternative => alternative.values ?? []);
    const withFile = alternatives.find(({ valueKind }) => browseKindForValue(valueKind));
    const onInput = (value: string) => {
        row.value = value;
        host.onChange();
    };
    if (values.length === 0 || (row.value && !values.includes(row.value))) {
        renderValueWidget(container, { row, spec: undefined, source: withFile ?? alternatives[0], host, onInput });
        return;
    }
    const select = createSelect(container, [
        { value: '', text: host.unsetText ?? '' },
        ...values.map(value => ({ value, text: value })),
        ...(withFile ? [{ value: CHOOSE_FILE, text: 'Choose a file…' }] : [])
    ]);
    select.value = row.value;
    select.onchange = () => {
        if (select.value !== CHOOSE_FILE) {
            onInput(select.value);
            return;
        }
        select.value = row.value;
        void host.desktop.chooseFile().then(path => {
            if (!path) return;
            onInput(path);
            host.render();
        });
    };
}

function renderValueWidget(container: HTMLElement, value: EditedValue): void {
    const { row, spec, source, host, onInput } = value;
    const widget = resolvePandocValueWidget(source);

    switch (widget.type) {
        case 'noneWidget':
            return;
        case 'numberWidget':
            createInput(container, row.value, onInput, 'number', host.unsetText ?? widget.placeholder);
            return;
        case 'selectWidget':
            renderValueSelect(container, value, widget.placeholder);
            return;
        case 'keyValueWidget':
            renderKeyValueControl(container, row.value, widget.separator ?? '=', onInput);
            return;
        case 'outputFileWidget':
            renderOutputFileControl(container, value);
            return;
        case 'formatWidget':
            createRowInput(container, value, widget.placeholder);
            createButton(container, '...', () => {
                new PandocFormatEditorModal(host.app, {
                    row,
                    field: spec?.mapsTo,
                    catalog: host.catalog,
                    variables: host.getTemplateContext().variables,
                    onApply: format => {
                        row.value = format;
                        host.render();
                    }
                }).open();
            }, 'Edit pandoc format');
            return;
        default: {
            const input = createRowInput(container, value, widget.placeholder);
            const browseKind = browseKindForValue(source?.valueKind);
            if (browseKind && !host.hasFieldTools) addBrowseButton(container, browseKind, input, onInput, host.desktop);
        }
    }
}

function createRowInput(
    container: HTMLElement,
    { row, source, host, onInput }: EditedValue,
    placeholder: string
): HTMLInputElement {
    const input = createTemplateValueInput(container, {
        placeholder: host.unsetText ?? placeholder,
        getValue: () => row.value,
        onInput,
        getTemplateContext: () => host.getTemplateContext(),
        fadeVaultDir: host.fadeVaultDir
    });
    if (host.hasFieldTools) {
        const browse = browseKindForValue(source?.valueKind) ?? host.browse;
        addFieldTools(input, { browse, browser: host.desktop, onChoose: onInput });
    }
    return input;
}

function renderValueSelect(
    container: HTMLElement,
    { row, source, host, onInput }: EditedValue,
    placeholder: string
): void {
    if (!source?.values?.length) {
        createInput(container, row.value, onInput, 'text', placeholder);
        return;
    }

    const select = createSelect(container, [
        ...(host.unsetText ? [{ value: '', text: host.unsetText }] : []),
        ...source.values.map(value => ({ value, text: value }))
    ]);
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
function renderOutputFileControl(container: HTMLElement, { row, host, onInput }: EditedValue): void {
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
            getTemplateContext: () => host.getTemplateContext(),
            fadeVaultDir: host.fadeVaultDir
        });
        input.addClass(`pem-pandoc-output-${cls}-input`);
        return input;
    };
    const setPart = (part: 'folder' | 'fileName', value: string) => {
        parts[part] = value;
        onInput(joinOutputFileValue(parts.folder, parts.fileName));
    };

    const folderInput = createPart('folder', 'folder', 'Folder');
    const onChoose = (folder: string) => setPart('folder', folder);
    if (!host.hasFieldTools) addBrowseButton(control, 'folder', folderInput, onChoose, host.desktop);
    const nameInput = createPart('fileName', 'file-name', 'File name');
    if (host.hasFieldTools) {
        addFieldTools(folderInput, { browse: 'folder', browser: host.desktop, onChoose });
        addFieldTools(nameInput, { browser: host.desktop, onChoose: name => setPart('fileName', name) });
    }
}

function splitOutputFileValue(value: string): { folder: string; fileName: string } {
    const trimmed = value.trim();
    if (!trimmed || trimmed === '-') return { folder: '', fileName: trimmed };
    if (!namesOutputFile(trimmed)) return { folder: trimmed.slice(0, -1), fileName: '' };

    return {
        folder: dirname(trimmed),
        fileName: basename(trimmed)
    };
}

function joinOutputFileValue(folder: string, fileName: string): string {
    const trimmedFolder = folder.trim();
    const trimmedFileName = fileName.trim();
    if (!trimmedFolder) return trimmedFileName;
    // The separator tells the folder from a file.
    if (!trimmedFileName) return `${trimmedFolder}/`;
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
            resolvePandocValueWidget(alternative).type === 'pathWidget');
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
    const widget = resolvePandocValueWidget(alternative);
    if (!value) return true;
    if (widget.type === 'noneWidget') return false;
    if (alternative.values) return alternative.values.includes(value);
    if (alternatives.some(item => item.values?.includes(value))) return false;
    if (alternative.id === 'URL') return looksLikeUrlValue(value);
    if (widget.type === 'numberWidget') return !Number.isNaN(Number(value));
    if (widget.type === 'keyValueWidget') return true;
    if (widget.type === 'keyWidget') return !knownKeyValueSeparators(alternatives)
        .some(separator => value.includes(separator));
    if (widget.type === 'pathWidget') return looksLikePathValue(value);
    return true;
}

function isFreeTextAlternative(alternative: OptionValueAlternative): boolean {
    return !['noneWidget', 'selectWidget', 'pathWidget']
        .includes(resolvePandocValueWidget(alternative).type);
}

function knownKeyValueSeparators(alternatives: OptionValueAlternative[]): string[] {
    return alternatives
        .map(alternative => resolvePandocValueWidget(alternative).separator)
        .filter((separator): separator is string => Boolean(separator));
}
