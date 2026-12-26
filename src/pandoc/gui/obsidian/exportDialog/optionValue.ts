import { isStandardOn, isSwitchedOn, readEntryValue, valueChoices } from '../../../core';
import { createInput, createSelect } from '../modals/controls';
import { addFieldTools } from '../modals/fieldTools';
import { renderValueControl } from '../modals/PandocCommandValueControls';
import { createTemplateValueInput } from '../modals/PandocTemplateValueInput';
import { createSwitch } from './elements';
import type { OptionEntry, ProfileOptionRow } from '../../../core';
import type { OptionsDialog } from './dialog';

export interface OptionValueConfig {
    entry: OptionEntry;
    /** The rows which the control stands for: one, or all rows of a switch. */
    rows: ProfileOptionRow[];
    /** Whether the export adds the option for the note. */
    isPlanned: boolean;
    dialog: OptionsDialog;
    /** Puts the row into the preset, or takes it out if the value is empty. */
    setValue: (value: string) => void;
    /** Is called after the value was changed in the row itself. */
    onRowChange: () => void;
    /** Puts the option into the command, or takes it out. */
    onSwitch: (isOn: boolean) => void;
}

const NOT_SET = 'Not set';
/** Their values are files, but Pandoc also takes addresses or names of programs. */
const FILE_OPTIONS = ['--css', '--filter', '--pdf-engine'];

/** Adds the control for the value of an option. The rows do not need to be in the preset yet. */
export function renderOptionValue(container: HTMLElement, config: OptionValueConfig): void {
    const { entry, rows, dialog } = config;
    const [row] = rows;
    const values = entry.values ?? plainValues(entry);
    if (entry.isSwitch) renderSwitch(container, config);
    else if (hasOptionalValue(entry)) renderOptionalValue(container, config, row);
    else if (values) renderChoices(container, config, values);
    else if (entry.variable) renderVariable(container, config, row);
    else {
        renderValueControl(container, row, entry.spec, {
            ...dialog,
            unsetText: unsetText(entry),
            browse: FILE_OPTIONS.includes(entry.option) ? 'file' : undefined,
            onChange: config.onRowChange
        });
        nameControls(container, entry);
    }
}

export function unsetText({ standard }: OptionEntry): string {
    return standard ?? NOT_SET;
}

function renderSwitch(container: HTMLElement, { entry, rows, isPlanned, dialog, onSwitch }: OptionValueConfig): void {
    const { controller } = dialog;
    const { optionRows } = controller.presets.selectedDraft();
    const own = rows.filter(row => optionRows.includes(row));
    const citations = controller.citationPlan();
    const isOn = () => {
        // Without the option, the plugin formats them anyway.
        if (entry.option === '--citeproc' && citations?.isAutomatic) return citations.isOn;
        return own.length > 0 ? isSwitchedOn(own[own.length - 1]) : isPlanned || isStandardOn(entry);
    };
    createSwitch(container, entry.name, isOn(), onSwitch);
}

/** For options like `--mathjax`, which can be there without a value. */
export function hasOptionalValue({ isSwitch, spec }: OptionEntry): boolean {
    return !isSwitch && spec.valueAlternatives?.some(({ id }) => id === 'none') === true;
}

function renderOptionalValue(container: HTMLElement, config: OptionValueConfig, row: ProfileOptionRow): void {
    const { entry, dialog, setValue, onSwitch } = config;
    const draft = dialog.controller.presets.selectedDraft();
    const isSet = draft.optionRows.includes(row);
    createSwitch(container, entry.name, isSet, onSwitch);
    if (!isSet) return;
    renderTextField(container, 'Optional value', () => row.value, setValue, dialog);
    nameControls(container, entry);
}

function renderChoices(
    container: HTMLElement,
    { entry, rows: [row], setValue }: OptionValueConfig,
    values: string[]
): void {
    const name = entry.variable ?? entry.option;
    const current = readEntryValue(entry, row);
    const known = values.includes(current) || !current ? values : [...values, current];
    const select = createSelect(container, [
        { value: '', text: unsetText(entry) },
        ...valueChoices(name, known).map(({ id, text }) => ({ value: id, text }))
    ], { label: entry.name });
    select.value = current;
    select.onchange = () => setValue(select.value);
}

function renderVariable(
    container: HTMLElement,
    { entry, dialog, setValue }: OptionValueConfig,
    row: ProfileOptionRow
): void {
    renderTextField(container, unsetText(entry), () => readEntryValue(entry, row), setValue, dialog);
    nameControls(container, entry);
}

function renderTextField(
    container: HTMLElement,
    placeholder: string,
    getValue: () => string,
    onInput: (value: string) => void,
    dialog: OptionsDialog
): void {
    const input = createTemplateValueInput(container, {
        placeholder, getValue, onInput, getTemplateContext: () => dialog.getTemplateContext()
    });
    addFieldTools(input, { browser: dialog.desktop, onChoose: onInput });
}

/** An option which Pandoc does not know has nothing but its text. */
export function renderUnknownValue(container: HTMLElement, row: ProfileOptionRow, dialog: OptionsDialog): void {
    const input = createInput(container, row.value, value => {
        row.value = value;
        dialog.onChange();
    }, 'text', 'No value');
    input.setAttribute('aria-label', `Value of ${row.key}`);
}

/** The values, if the option takes no other ones. */
function plainValues({ spec }: OptionEntry): string[] | undefined {
    const hasTypes = (spec.valueAlternatives?.length ?? 0) > 1;
    return spec.valueKind === 'enum' && !hasTypes ? spec.values : undefined;
}

function nameControls(container: HTMLElement, { name }: OptionEntry): void {
    container.querySelectorAll('input, select').forEach(control => {
        if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', name);
    });
}
