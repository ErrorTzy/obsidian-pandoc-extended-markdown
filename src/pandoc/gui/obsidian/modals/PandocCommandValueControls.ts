import { createButton, createInput, createSelect } from './controls';
import { PandocFormatEditorModal } from './PandocFormatEditorModal';
import { addFieldTools } from './fieldTools';
import { browseKindForValue } from './PandocPathBrowse';
import { createTemplateValueInput } from './PandocTemplateValueInput';
import {
    basename,
    dirname,
    joinPath,
    namesOutputFile,
    resolvePandocValueWidget
} from '../../../core';
import type { BrowseKind } from './PandocPathBrowse';
import type { App } from 'obsidian';
import type {
    OptionValueAlternative,
    OptionSpec,
    PandocDesktopPort,
    PandocOptionCatalog,
    ProfileOptionRow,
    TemplateVariableContext
} from '../../../core';

/** The dialog which shows the values. */
export interface PandocValueHost {
    app: App;
    catalog: PandocOptionCatalog;
    desktop: Pick<PandocDesktopPort, 'chooseFile' | 'chooseFolder'>;
    getTemplateContext(): TemplateVariableContext;
    /** What an empty field says, instead of the type of the value. */
    unsetText?: string;
    /** What to browse for if the option does not say it, as it takes more than paths. */
    browse?: BrowseKind;
    /** Draws the dialog anew, after a change of more than one value. */
    render: () => void;
    /** Updates everything which depends on a value, after a change of it. */
    onChange: () => void;
}

/** Is no value of any option. */
const CHOOSE_FILE = 'choose a file';

interface EditedValue {
    row: ProfileOptionRow;
    spec: OptionSpec | undefined;
    /** What the value is: the option itself, or one of the types which it takes. */
    source: OptionSpec | OptionValueAlternative | undefined;
    host: PandocValueHost;
    onInput: (value: string) => void;
}

export function renderValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    spec: OptionSpec | undefined,
    host: PandocValueHost
): void {
    const alternatives = hybridAlternatives(spec);
    if (alternatives) {
        renderMergedValueControl(container, row, alternatives, host);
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

/** One control for all types: a list if there are known values, and else a field which takes any text. */
function renderMergedValueControl(
    container: HTMLElement,
    row: ProfileOptionRow,
    alternatives: OptionValueAlternative[],
    host: PandocValueHost
): void {
    const values = alternatives.flatMap(alternative => alternative.values ?? []);
    const withFile = alternatives.find(({ valueKind }) => browseKindForValue(valueKind));
    const onInput = (value: string) => {
        row.value = value;
        host.onChange();
    };
    if (values.length === 0 || (row.value && !values.includes(row.value))) {
        // A field for one number cannot show a list of them.
        const withText = alternatives.find(alternative =>
            !['noneWidget', 'numberWidget'].includes(resolvePandocValueWidget(alternative).type));
        const source = withFile ?? withText ?? alternatives[0];
        renderValueWidget(container, { row, spec: undefined, source, host, onInput });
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
        default:
            createRowInput(container, value, widget.placeholder);
    }
}

function createRowInput(
    container: HTMLElement,
    { row, source, host, onInput }: EditedValue,
    placeholder: string
): void {
    const input = createTemplateValueInput(container, {
        placeholder: host.unsetText ?? placeholder,
        getValue: () => row.value,
        onInput,
        getTemplateContext: () => host.getTemplateContext()
    });
    const browse = browseKindForValue(source?.valueKind) ?? host.browse;
    addFieldTools(input, { browse, browser: host.desktop, onChoose: onInput });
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
            getTemplateContext: () => host.getTemplateContext()
        });
        input.addClass(`pem-pandoc-output-${cls}-input`);
        return input;
    };
    const setPart = (part: 'folder' | 'fileName', value: string) => {
        parts[part] = value;
        onInput(joinOutputFileValue(parts.folder, parts.fileName));
    };

    const folderInput = createPart('folder', 'folder', 'Folder');
    addFieldTools(folderInput, {
        browse: 'folder', browser: host.desktop, onChoose: folder => setPart('folder', folder)
    });
    const nameInput = createPart('fileName', 'file-name', 'File name');
    addFieldTools(nameInput, { browser: host.desktop, onChoose: name => setPart('fileName', name) });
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
