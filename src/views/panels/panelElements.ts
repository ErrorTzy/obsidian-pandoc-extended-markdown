export function createPanelElement<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string
): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    element.className = className.trim();
    return element;
}

/** Create a button whose clicks do not reach the item around it. */
export function createPanelButton(text: string, className: string, action: () => void): HTMLButtonElement {
    const button = createPanelElement('button', `pem-panel-action ${className}`);
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', event => {
        event.stopPropagation();
        action();
    });
    return button;
}
