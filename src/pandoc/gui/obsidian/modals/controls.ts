import type { ValidationIssue } from '../../../core';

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

export function createTextField(
    container: HTMLElement,
    label: string,
    value: string,
    onInput: (value: string) => void
): void {
    const field = container.createDiv({ cls: 'pem-pandoc-preset-field' });
    field.createEl('label', { text: label });
    createInput(field, value, onInput);
}

/** Returns the element whose text is the command. */
export function createCommandLine(container: HTMLElement): HTMLElement {
    const panel = container.createDiv({ cls: 'pem-pandoc-command-panel' });
    panel.createEl('div', { cls: 'pem-pandoc-command-label', text: 'Preview command:' });
    return panel.createEl('code', { cls: 'pem-pandoc-command-preview' });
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
