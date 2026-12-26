import { setIcon } from 'obsidian';

import { createButton } from '../modals/controls';

const FOCUS_KEY = 'data-focus-key';
const COPIED_DURATION_MS = 2000;

/** Draws a part anew without taking the focus from the control which has the same key afterwards. */
export function keepFocus(container: HTMLElement, draw: () => void): void {
    const active = container.contains(document.activeElement) ? document.activeElement : null;
    const key = active?.closest(`[${FOCUS_KEY}]`)?.getAttribute(FOCUS_KEY);
    draw();
    if (key === null || key === undefined || container.contains(document.activeElement)) return;
    const target = Array.from(container.querySelectorAll<HTMLElement>(`[${FOCUS_KEY}]`))
        .find(element => element.getAttribute(FOCUS_KEY) === key);
    findControl(target)?.focus({ preventScroll: true });
}

/** Names a control, or the element around it, for `keepFocus`. */
export function setFocusKey(element: HTMLElement, key: string): void {
    element.setAttribute(FOCUS_KEY, key);
}

export function findControl(element: HTMLElement | null | undefined): HTMLElement | null {
    if (!element) return null;
    return element.matches('input, select, button') ?
        element :
        element.querySelector<HTMLElement>('input, select, button');
}

export function createIcon(container: HTMLElement, icon: string, cls = ''): HTMLElement {
    const element = container.createSpan({ cls: `pem-export-icon ${cls}`.trim(), attr: { 'aria-hidden': 'true' } });
    setIcon(element, icon);
    return element;
}

/** A button which only shows an icon. */
export function createIconButton(
    container: HTMLElement,
    icon: string,
    label: string,
    onClick: (event: MouseEvent) => void
): HTMLButtonElement {
    const button = container.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } });
    setIcon(button, icon);
    button.onclick = onClick;
    return button;
}

/** A switch which looks like those in the settings of Obsidian. */
export function createSwitch(
    container: HTMLElement,
    label: string,
    isOn: boolean,
    onChange: (isOn: boolean) => void
): HTMLInputElement {
    const frame = container.createDiv({ cls: 'checkbox-container' });
    const input = frame.createEl('input', { type: 'checkbox', attr: { role: 'switch', 'aria-label': label } });
    const show = () => frame.classList.toggle('is-enabled', input.checked);
    input.checked = isOn;
    input.onchange = () => {
        show();
        onChange(input.checked);
    };
    frame.onclick = event => {
        if (event.target !== input && !input.disabled) input.click();
    };
    show();
    return input;
}

export function createCopyButton(container: HTMLElement, getText: () => string): void {
    const button = createButton(container, 'Copy', () => {
        void navigator.clipboard.writeText(getText()).then(() => {
            button.setText('Copied');
            window.setTimeout(() => button.setText('Copy'), COPIED_DURATION_MS);
        });
    }, 'Copy the command');
}

export interface Fold {
    element: HTMLDetailsElement;
    summary: HTMLElement;
    body: HTMLElement;
}

/** Something which opens with a click. `isOpen` remembers it when the dialog is drawn anew. */
export function createFold(container: HTMLElement, text: string, folds: Map<string, boolean>, id: string): Fold {
    const element = container.createEl('details', { cls: 'pem-export-fold' });
    element.open = folds.get(id) ?? false;
    element.ontoggle = () => folds.set(id, element.open);
    const summary = element.createEl('summary');
    createIcon(summary, 'chevron-right', 'pem-export-fold-icon');
    const label = summary.createSpan({ text });
    return { element, summary: label, body: element.createDiv({ cls: 'pem-export-fold-body' }) };
}
