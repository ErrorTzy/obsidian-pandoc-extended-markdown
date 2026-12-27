import { createCopyButton } from '../modals/controls';
import { createFold } from './elements';
import type { ExportDialogPart, OptionsDialog } from './dialog';

const FOLD_ID = 'command';

/** The command which the export runs, for people who want to see or to copy it. */
export class CommandView implements ExportDialogPart {
    private readonly dialog: OptionsDialog;
    private readonly codeEl: HTMLElement;

    constructor(
        parent: HTMLElement,
        dialog: OptionsDialog,
        folds: Map<string, boolean>,
        note = 'This is what runs when you export.'
    ) {
        this.dialog = dialog;
        const { body } = createFold(parent, 'Command', folds, FOLD_ID);
        const row = body.createDiv({ cls: 'pem-export-command-note' });
        row.createSpan({ text: note });
        createCopyButton(row, 'Copy', () => this.dialog.controller.commandLine(), 'Copy the command');
        this.codeEl = body.createEl('code', { cls: 'pem-pandoc-command-preview' });
        this.update();
    }

    update(): void {
        this.codeEl.setText(this.dialog.controller.commandLine());
    }
}
