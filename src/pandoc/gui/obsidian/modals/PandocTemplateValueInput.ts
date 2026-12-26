import { getVariableSuggestions, templateDisplayParts } from './PandocTemplateDisplay';
import type { TemplateVariableContext } from '../../../core';

export interface TemplateValueInputOptions {
    placeholder: string;
    getValue: () => string;
    onInput: (value: string) => void;
    getTemplateContext: () => TemplateVariableContext;
    fadeVaultDir?: boolean;
}

/** Where a variable goes, and what is already typed of its name. */
interface VariableTrigger {
    start: number;
    query: string;
}

const ACTIVE_CLASS = 'is-active';
const REFRESH_DISPLAY_EVENT = 'pem-pandoc-refresh-display';
const SHOW_VARIABLES_EVENT = 'pem-pandoc-show-variables';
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
        attr: { placeholder: options.placeholder, spellcheck: 'false' }
    });
    const display = frame.createDiv({ cls: 'pem-pandoc-string-display' });
    connectStringOverflowIndicator(frame, input);
    const suggestions = container.createDiv({ cls: 'pem-pandoc-key-suggestions pem-pandoc-variable-suggestions' });
    const suggest = (trigger: VariableTrigger | undefined) => renderVariableSuggestions(suggestions, input, trigger, options);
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
        suggest(getVariableTrigger(input.value, cursorOf(input)));
    };
    input.addEventListener(SHOW_VARIABLES_EVENT, () => {
        const isShown = suggestions.childElementCount > 0;
        const cursor = document.activeElement === input ? cursorOf(input) : undefined;
        input.focus();
        if (cursor === undefined) input.setSelectionRange(input.value.length, input.value.length);
        suggest(isShown ? undefined : getVariableTrigger(input.value, cursorOf(input)) ?? { start: cursorOf(input), query: '' });
    });
    input.addEventListener('keydown', event => useSuggestionsWithKeys(event, suggestions));
    input.addEventListener('blur', () => {
        // The click on a suggestion comes after the blur.
        window.setTimeout(() => {
            if (document.activeElement !== input) suggestions.empty();
        }, 120);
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

/** Suggests the variables as if the user had typed a `$` where the cursor is. A second call hides them. */
export function showVariables(input: HTMLInputElement): void {
    input.dispatchEvent(new Event(SHOW_VARIABLES_EVENT));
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
    trigger: VariableTrigger | undefined,
    options: TemplateValueInputOptions
): void {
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
    container.firstElementChild?.classList.add(ACTIVE_CLASS);
    container.scrollIntoView?.({ block: 'nearest' });
}

/** The arrows choose a suggestion, Enter takes it, and Escape only closes the list. */
function useSuggestionsWithKeys(event: KeyboardEvent, container: HTMLElement): void {
    const buttons = Array.from(container.querySelectorAll('button'));
    if (buttons.length === 0 || event.isComposing) return;
    const index = buttons.findIndex(button => button.classList.contains(ACTIVE_CLASS));
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step !== undefined) {
        const next = buttons[(index + step + buttons.length) % buttons.length];
        buttons[index]?.classList.remove(ACTIVE_CLASS);
        next.classList.add(ACTIVE_CLASS);
        next.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') buttons[index]?.click();
    else if (event.key === 'Escape') container.empty();
    else return;
    event.preventDefault();
    event.stopPropagation();
}

function cursorOf(input: HTMLInputElement): number {
    return input.selectionStart ?? input.value.length;
}

function getVariableTrigger(value: string, cursor: number): VariableTrigger | undefined {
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
