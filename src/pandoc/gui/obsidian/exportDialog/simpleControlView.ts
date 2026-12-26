import {
    basename,
    canUseSimpleControl,
    isAlwaysComplete,
    readSimpleValue,
    renderExportTemplate,
    writeSimpleValue
} from '../../../core';
import { createSelect } from '../modals/controls';
import { createSwitch, keepFocus, setFocusKey } from './elements';
import { createSettingRow } from './settingRow';
import type { SimpleControl, SimpleValue } from '../../../core';
import type { ExportDialogPart, OptionsDialog } from './dialog';
import type { SettingRow } from './settingRow';

const CUSTOM = 'custom';
const FILE = 'file';
const CHOOSE_FILE = 'choose-file';

/** One control of “Simple”. It always shows what the options of the preset say. */
export class SimpleControlView implements ExportDialogPart {
    private readonly row: SettingRow;
    private readonly control: SimpleControl;
    private readonly dialog: OptionsDialog;
    private shown = '';

    constructor(parent: HTMLElement, control: SimpleControl, dialog: OptionsDialog) {
        this.control = control;
        this.dialog = dialog;
        this.row = createSettingRow(parent, control.label, control.description);
        setFocusKey(this.row.control, `simple ${control.label}`);
        this.update();
    }

    update(): void {
        const { control, row } = this;
        const { catalog, controller } = this.dialog;
        const draft = controller.presets.selectedDraft();
        const value = readSimpleValue(draft, control, catalog);
        const canUse = canUseSimpleControl(draft, control, catalog, isAlwaysComplete(controller.fileType()));
        const state = JSON.stringify([value, canUse]);
        if (state === this.shown) return;
        this.shown = state;

        row.showDescription(canUse ? control.description ?? '' : 'Only in a complete document');
        row.element.classList.toggle('is-disabled', !canUse);
        keepFocus(row.element, () => {
            row.control.empty();
            const input = control.kind === 'toggle' && value.kind === 'choice' ?
                this.renderSwitch(value.id === 'on') :
                this.renderSelect(value);
            input.disabled = !canUse;
        });
    }

    private renderSwitch(isOn: boolean): HTMLInputElement {
        const { control, row } = this;
        return createSwitch(row.control, control.label, isOn, checked =>
            this.write({ kind: 'choice', id: checked ? 'on' : 'off' }));
    }

    private renderSelect(value: SimpleValue): HTMLSelectElement {
        const { control, row } = this;
        const own = this.ownOption(value);
        const select = createSelect(row.control, [
            ...control.choices.map(({ id, text }) => ({ value: id, text })),
            ...(own ? [own] : []),
            ...(control.fileChoice ? [{ value: CHOOSE_FILE, text: control.fileChoice }] : [])
        ], { label: control.label });
        select.value = own?.value ?? (value.kind === 'choice' ? value.id : '');
        const shown = select.value;
        select.onchange = () => {
            const id = select.value;
            if (id === CHOOSE_FILE) {
                select.value = shown;
                void this.chooseFile(value.kind === 'file' ? value.path : undefined);
            } else if (id !== own?.value) {
                this.write({ kind: 'choice', id });
            }
        };
        return select;
    }

    /** The entry for a value which is not one of the choices. */
    private ownOption(value: SimpleValue): { value: string; text: string } | undefined {
        if (value.kind === 'custom') return { value: CUSTOM, text: `Custom: ${value.text || 'empty'}` };
        if (value.kind !== 'file') return undefined;
        const name = basename(renderExportTemplate(value.path, this.dialog.getTemplateContext().variables));
        return { value: FILE, text: this.control.isExample ? `Like “${name}”` : name };
    }

    private async chooseFile(current: string | undefined): Promise<void> {
        const path = await this.dialog.desktop.chooseFile(current);
        if (path) this.write({ kind: 'file', path });
    }

    private write(value: Exclude<SimpleValue, { kind: 'custom' }>): void {
        const { catalog, controller, onChange } = this.dialog;
        writeSimpleValue(controller.presets.selectedDraft(), this.control, value, catalog);
        onChange();
    }
}
