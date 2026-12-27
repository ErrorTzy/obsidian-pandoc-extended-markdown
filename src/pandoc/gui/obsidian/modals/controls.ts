import { Notice } from 'obsidian';

import { windowOf } from './ownWindow';
import type { ValidationIssue } from '../../../core';

const COPIED_DURATION_MS = 2000;

export function createButton(
    container: HTMLElement,
    text: string,
    onClick: () => void,
    label = text
): HTMLButtonElement {
    const button = container.createEl('button', { text, attr: { 'aria-label': label } });
    button.onclick = onClick;
    return button;
}

/** Copies what `getText` returns, and says so for a moment. */
export function createCopyButton(
    container: HTMLElement,
    text: string,
    getText: () => string,
    label = text
): HTMLButtonElement {
    const button = createButton(container, text, () => {
        // The clipboard of another window refuses while that window is not in use.
        const own = windowOf(button);
        void own.navigator.clipboard.writeText(getText()).then(() => {
            button.setText('Copied');
            own.setTimeout(() => button.setText(text), COPIED_DURATION_MS);
        }, () => {
            new Notice('The text could not be copied.');
        });
    }, label);
    return button;
}

export function createInput(
    container: HTMLElement,
    value: string,
    onInput: (value: string) => void,
    type = 'text',
    placeholder = ''
): HTMLInputElement {
    const input = container.createEl('input', { type, attr: { placeholder } });
    input.value = value;
    input.oninput = () => onInput(input.value);
    return input;
}

export function createSelect(
    container: HTMLElement,
    options: Array<{ value: string; text: string }>,
    settings: { label?: string; frameClass?: string } = {}
): HTMLSelectElement {
    const frame = container.createDiv({
        cls: ['pem-pandoc-select-frame', settings.frameClass].filter(Boolean).join(' ')
    });
    const select = frame.createEl('select', {
        attr: settings.label ? { 'aria-label': settings.label } : {}
    });
    for (const { value, text } of options) select.createEl('option', { value, text });
    return select;
}

/** Fills `container` with the list of problems, and leaves it empty if there are none. */
export function showProblems(container: HTMLElement, issues: ValidationIssue[]): void {
    container.empty();
    if (issues.length === 0) return;
    const list = container.createEl('ul', { cls: 'pem-pandoc-validation' });
    for (const issue of issues) {
        list.createEl('li', { cls: `is-${issue.severity}`, text: issue.message });
    }
}
