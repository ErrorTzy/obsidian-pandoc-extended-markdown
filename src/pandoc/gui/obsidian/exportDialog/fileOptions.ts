import { findOptionSpec, isCoreOption } from '../../../core';
import { renderValueControl } from '../modals/PandocCommandValueControls';
import { setFocusKey } from './elements';
import type { OptionField, ProfileOptionRow } from '../../../core';
import type { ExportDialogPart, OptionsDialog } from './dialog';

const NAMES: Partial<Record<OptionField, string>> = { from: 'Read the note as', to: 'Write as', output: 'Save to' };

/** The files and formats of the command. Unlike other options, they are always there. */
export class FileOptions implements ExportDialogPart {
    private readonly dialog: OptionsDialog;

    constructor(parent: HTMLElement, dialog: OptionsDialog) {
        this.dialog = dialog;
        const container = parent.createDiv({ cls: 'pem-export-files' });
        for (const row of dialog.controller.presets.selectedDraft().optionRows) this.renderRow(container, row);
    }

    /** The controls show their values themselves. */
    update(): void {}

    private renderRow(container: HTMLElement, row: ProfileOptionRow): void {
        const { dialog } = this;
        const spec = findOptionSpec(dialog.catalog, row.key);
        const isInput = row.role === 'input';
        if (!isInput && !(spec && isCoreOption(spec))) return;
        const field = isInput ? 'input' : spec!.mapsTo!;
        const element = container.createDiv({ cls: 'pem-export-file', attr: { 'data-field': field } });
        element.createDiv({ cls: 'pem-export-setting-name', text: isInput ? 'Note' : NAMES[spec!.mapsTo!] });
        const value = element.createDiv({ cls: 'pem-export-option-value' });
        setFocusKey(value, `file ${field}`);
        renderValueControl(value, row, spec, {
            ...dialog,
            onChange: () => {
                // The file which the preset names counts again, instead of the one in the footer.
                if (field === 'output') dialog.controller.resetTarget();
                dialog.onChange();
            }
        });
    }
}
