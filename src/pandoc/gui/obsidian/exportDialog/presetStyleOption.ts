import { readDraftStyle, setDraftStyle } from '../../../core';
import { CitationStylePicker } from '../modals/CitationStylePicker';
import { focusedIn } from '../modals/ownWindow';
import { createSettingRow } from './settingRow';
import type { FileType } from '../../../core';
import type { ExportDialogPart, OptionsDialog } from './dialog';
import type { SettingRow } from './settingRow';

const NO_STYLE = 'That of the note, or of the settings';

/** The citation style of a preset. The export dialog instead shows what happens to the citations of its note. */
export class PresetStyleOption implements ExportDialogPart {
    private readonly dialog: OptionsDialog;
    private readonly row: SettingRow;
    private shown?: string;

    constructor(container: HTMLElement, dialog: OptionsDialog) {
        this.dialog = dialog;
        this.row = createSettingRow(container, 'Citation style', 'For notes which cite sources.');
        this.row.element.addClass('pem-export-preset-style');
        this.update();
    }

    /** Lists of sources have no citations. */
    static isFor({ id }: FileType): boolean {
        return id !== 'bibliography' && id !== 'custom';
    }

    update(): void {
        const style = readDraftStyle(this.draft()) ?? '';
        if (style === this.shown) return;
        this.shown = style;
        void this.render(style);
    }

    private async render(style: string): Promise<void> {
        const { citationFiles: files, onChange } = this.dialog;
        const entry = style ? await files.describeStyle(style) : { name: NO_STYLE, value: '', trouble: undefined };
        // Meanwhile the user may have chosen another one.
        if (style !== this.shown) return;
        const { control } = this.row;
        const hadFocus = focusedIn(control) !== null;
        control.empty();
        const picker = new CitationStylePicker(control, {
            label: 'Citation style',
            files,
            style: entry,
            defaultStyle: '',
            language: 'en',
            automatic: NO_STYLE,
            onChoose: value => {
                setDraftStyle(this.draft(), value);
                onChange();
            }
        });
        if (hadFocus) picker.focus();
        this.row.showDescription(entry.trouble ?? 'For notes which cite sources.');
    }

    private draft() {
        return this.dialog.controller.presets.selectedDraft();
    }
}
