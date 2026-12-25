import { setTooltip } from 'obsidian';
import { DECORATION_STYLES } from '../../core/constants';

export function createElement<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text = ''
): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

export function addTooltip(element: HTMLElement, text: string): void {
    setTooltip(element, text, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
}
