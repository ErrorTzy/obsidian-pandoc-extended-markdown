import { App, Modal, Setting } from 'obsidian';

export interface ConfirmModalText {
    title: string;
    paragraphs: string[];
    confirmLabel: string;
}

/** Asks a question. Closing the dialog in any other way than with its confirm button declines. */
export class ConfirmModal extends Modal {
    private readonly text: ConfirmModalText;
    private readonly onAnswer: (confirmed: boolean) => void;
    private confirmed = false;

    constructor(app: App, text: ConfirmModalText, onAnswer: (confirmed: boolean) => void) {
        super(app);
        this.text = text;
        this.onAnswer = onAnswer;
    }

    onOpen(): void {
        this.titleEl.setText(this.text.title);
        for (const paragraph of this.text.paragraphs) {
            this.contentEl.createEl('p', { text: paragraph });
        }
        new Setting(this.contentEl)
            .addButton(button => button
                .setButtonText('Cancel')
                .onClick(() => this.close()))
            .addButton(button => button
                .setButtonText(this.text.confirmLabel)
                .setCta()
                .onClick(() => {
                    this.confirmed = true;
                    this.close();
                }));
    }

    onClose(): void {
        this.contentEl.empty();
        this.onAnswer(this.confirmed);
    }
}

export function askToConfirm(app: App, text: ConfirmModalText): Promise<boolean> {
    return new Promise(resolve => new ConfirmModal(app, text, resolve).open());
}
