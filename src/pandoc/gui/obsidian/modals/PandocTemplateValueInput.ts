import { getVariableSuggestions, templateDisplayParts } from './PandocTemplateDisplay';
import type { TemplateVariableContext } from '../../../core';

export interface TemplateValueInputOptions {
    placeholder: string;
    getValue: () => string;
    onInput: (value: string) => void;
    getTemplateContext: () => TemplateVariableContext;
    fadeVaultDir?: boolean;
}

const REFRESH_DISPLAY_EVENT = 'pem-pandoc-refresh-display';
const INPUT_CLASS = 'pem-pandoc-string-input';

/**
 * A text field for a value with `${variables}`. It shows the template while it has the focus and
 * the filled-in value otherwise, and suggests variables after a `$`.
 */
export function createTemplateValueInput(
    container: HTMLElement,
    options: TemplateValueInputOptions
): HTMLInputElement {
    const frame = container.createDiv({ cls: 'pem-pandoc-string-input-frame' });
    const input = frame.createEl('input', {
        type: 'text',
        cls: INPUT_CLASS,
        attr: { placeholder: options.placeholder }
    });
    const display = frame.createDiv({ cls: 'pem-pandoc-string-display' });
    connectStringOverflowIndicator(frame, input);
    const suggestions = container.createDiv({ cls: 'pem-pandoc-key-suggestions pem-pandoc-variable-suggestions' });
    const showResolvedDisplay = () => {
        renderDisplay(frame, display, options);
        input.value = display.textContent ?? '';
        frame.classList.add('is-display-mode');
        refreshStringOverflowIndicator(frame, input);
    };

    input.addEventListener('focus', () => {
        frame.classList.remove('is-display-mode');
        input.value = options.getValue();
        refreshStringOverflowIndicator(frame, input);
    });
    input.oninput = () => {
        options.onInput(input.value);
        refreshStringOverflowIndicator(frame, input);
        renderVariableSuggestions(suggestions, input, options);
    };
    input.addEventListener('blur', () => {
        // The click on a suggestion comes after the blur.
        window.setTimeout(() => suggestions.empty(), 120);
        showResolvedDisplay();
    });
    input.addEventListener(REFRESH_DISPLAY_EVENT, () => {
        if (document.activeElement !== input) showResolvedDisplay();
    });
    display.onmousedown = event => event.preventDefault();
    display.onclick = () => input.focus();
    showResolvedDisplay();

    return input;
}

/** Shows the current values of all template fields inside `container`. */
export function refreshTemplateDisplays(container: HTMLElement): void {
    container
        .querySelectorAll<HTMLInputElement>(`.${INPUT_CLASS}`)
        .forEach(refreshTemplateDisplay);
}

export function refreshTemplateDisplay(input: HTMLInputElement): void {
    input.dispatchEvent(new Event(REFRESH_DISPLAY_EVENT));
}

function connectStringOverflowIndicator(frame: HTMLElement, input: HTMLInputElement): void {
    refreshStringOverflowIndicator(frame, input);
    input.addEventListener('change', () => refreshStringOverflowIndicator(frame, input));
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => refreshStringOverflowIndicator(frame, input));
    observer.observe(input);
}

function refreshStringOverflowIndicator(frame: HTMLElement, input: HTMLInputElement): void {
    window.requestAnimationFrame(() => {
        const isOverflowing = input.value.length > 0 && input.scrollWidth > input.clientWidth + 1;
        frame.classList.toggle('is-overflowing', isOverflowing);
        if (isOverflowing) {
            frame.setAttribute('data-overflow-side', 'left');
            input.scrollLeft = input.scrollWidth;
        } else {
            frame.removeAttribute('data-overflow-side');
            input.scrollLeft = 0;
        }
    });
}

function renderDisplay(
    frame: HTMLElement,
    display: HTMLElement,
    options: TemplateValueInputOptions
): void {
    const template = options.getValue();
    const parts = templateDisplayParts(template, options.getTemplateContext().variables, options.fadeVaultDir);

    frame.classList.toggle('has-muted-display-prefix', parts[0]?.muted === true);
    display.empty();
    display.setAttribute('title', template);
    const content = display.createDiv({ cls: 'pem-pandoc-string-display-content' });
    for (const part of parts) {
        const span = content.createEl('span', { text: part.text });
        if (part.muted) span.addClass('pem-pandoc-string-display-muted');
    }
}

function renderVariableSuggestions(
    container: HTMLElement,
    input: HTMLInputElement,
    options: TemplateValueInputOptions
): void {
    const trigger = getVariableTrigger(input.value, input.selectionStart ?? input.value.length);
    container.empty();
    if (!trigger) return;

    for (const suggestion of getVariableSuggestions(trigger.query, options.getTemplateContext())) {
        const button = container.createEl('button', { cls: 'pem-pandoc-variable-suggestion' });
        button.createEl('span', {
            cls: 'pem-pandoc-variable-suggestion-name',
            text: `\${${suggestion.name}}`
        });
        button.createEl('span', {
            cls: 'pem-pandoc-variable-suggestion-value',
            text: suggestion.value,
            attr: { title: suggestion.value }
        });
        button.onmousedown = event => event.preventDefault();
        button.onclick = () => {
            insertVariable(input, trigger.start, suggestion.name);
            options.onInput(input.value);
            container.empty();
        };
    }
}

function getVariableTrigger(value: string, cursor: number): { start: number; query: string } | undefined {
    const match = value.slice(0, cursor).match(/\$[{]?([A-Za-z_][A-Za-z0-9_]*)?$/);
    if (!match) return undefined;

    return {
        start: match.index ?? cursor,
        query: match[1] ?? ''
    };
}

function insertVariable(input: HTMLInputElement, start: number, name: string): void {
    const cursor = input.selectionStart ?? input.value.length;
    input.value = `${input.value.slice(0, start)}\${${name}}${input.value.slice(cursor)}`;
    const nextCursor = start + name.length + 3;
    input.setSelectionRange(nextCursor, nextCursor);
    input.focus();
}
