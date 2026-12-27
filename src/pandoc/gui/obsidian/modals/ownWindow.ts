/**
 * Obsidian opens a dialog in the window which is in use, which can be a popout window. The global `document`
 * and `window` are those of the main window, where nothing of such a dialog has the focus, and whose timers
 * and frames can stand still while it is hidden. So everything asks the document and the window of its element.
 */

export function hasFocus(element: Element): boolean {
    return element.ownerDocument.activeElement === element;
}

/** What has the focus inside of `container`, which can be the container itself. */
export function focusedIn(container: Element): Element | null {
    const { activeElement } = container.ownerDocument;
    return activeElement && container.contains(activeElement) ? activeElement : null;
}

/** For timers, frames, and the clipboard. */
export function windowOf(element: Element): Window {
    return element.ownerDocument.defaultView ?? window;
}
