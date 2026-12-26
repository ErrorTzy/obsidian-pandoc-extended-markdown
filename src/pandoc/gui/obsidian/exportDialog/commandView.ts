import { createCopyButton, createFold } from './elements';
import type { ExportDialog, ExportDialogPart } from './dialog';

const FOLD_ID = 'command';

/** The command which the export runs, for people who want to see or to copy it. */
export class CommandView implements ExportDialogPart {
    private readonly dialog: ExportDialog;
    private readonly codeEl: HTMLElement;

    constructor(parent: HTMLElement, dialog: ExportDialog, folds: Map<string, boolean>) {
        this.dialog = dialog;
        const { body } = createFold(parent, 'Command', folds, FOLD_ID);
        const row = body.createDiv({ cls: 'pem-export-command-note' });
        row.createSpan({ text: 'This is what runs when you export.' });
        createCopyButton(row, () => this.dialog.controller.commandLine());
        this.codeEl = body.createEl('code', { cls: 'pem-pandoc-command-preview' });
        this.update();
    }

    update(): void {
        this.codeEl.setText(this.dialog.controller.commandLine());
    }
}
