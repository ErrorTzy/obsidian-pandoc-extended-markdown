import { Modal } from 'obsidian';
import type { App } from 'obsidian';

import { createButton } from './controls';

export interface Choice<Value> {
    value: Value;
    text: string;
    kind?: 'mod-cta' | 'mod-warning';
}

export interface Question<Value> {
    title: string;
    text: string;
    choices: Array<Choice<Value>>;
}

/** Returns what the user chooses, or nothing if they close the question. */
export function askQuestion<Value>(app: App, question: Question<Value>): Promise<Value | undefined> {
    return new Promise(resolve => {
        new ChoiceModal(app, question, resolve).open();
    });
}

class ChoiceModal<Value> extends Modal {
    private readonly question: Question<Value>;
    private readonly onAnswer: (value: Value | undefined) => void;
    private answer?: Value;

    constructor(app: App, question: Question<Value>, onAnswer: (value: Value | undefined) => void) {
        super(app);
        this.question = question;
        this.onAnswer = onAnswer;
    }

    onOpen(): void {
        const { title, text, choices } = this.question;
        this.modalEl.addClass('pem-pandoc-question-modal');
        this.titleEl.setText(title);
        this.contentEl.createEl('p', { text });
        const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
        for (const { value, text: buttonText, kind } of choices) {
            const button = createButton(buttons, buttonText, () => {
                this.answer = value;
                this.close();
            });
            if (kind) button.addClass(kind);
        }
    }

    onClose(): void {
        this.contentEl.empty();
        this.onAnswer(this.answer);
    }
}
