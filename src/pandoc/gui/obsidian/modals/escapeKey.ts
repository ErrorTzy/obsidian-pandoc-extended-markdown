import { Scope } from 'obsidian';
import type { Modal } from 'obsidian';

import { focusedIn } from './ownWindow';

/** What the Tab key can reach. */
const FOCUSABLE = ['a[href]', 'button', 'input', 'select', 'textarea', '[tabindex]']
    .map(selector => `${selector}:not([disabled]):not([tabindex="-1"])`)
    .join(', ');

/**
 * Lets Escape first close what is open inside of a dialog. Obsidian closes a dialog before its elements
 * get the key, so that they cannot keep it for themselves. With this, the dialog closes only if no
 * element has used the key, which it tells with `preventDefault`. Returns what has to be called at the end.
 */
export function closeWithUnusedEscape({ app, containerEl }: Modal, close: () => void): () => void {
    // The dialog can be in a window of its own.
    const { ownerDocument } = containerEl;
    const scope = new Scope();
    let pressed: KeyboardEvent | undefined;
    // Without a result, the key goes on to the elements. It is not called for a dialog or a menu on top.
    scope.register(null, 'Escape', event => {
        pressed = event;
    });
    const onKey = (event: KeyboardEvent) => {
        // An input method uses the key while it composes a word.
        if (event === pressed && !event.defaultPrevented && !event.isComposing) close();
    };
    // Obsidian keeps the focus in the dialog whose scope is on top, which is no longer that of the dialog.
    const onFocus = (event: FocusEvent) => bringFocusBack(containerEl, event.target as Node | null);
    app.keymap.pushScope(scope);
    ownerDocument.addEventListener('keydown', onKey);
    ownerDocument.addEventListener('focusin', onFocus);

    return () => {
        app.keymap.popScope(scope);
        ownerDocument.removeEventListener('keydown', onKey);
        ownerDocument.removeEventListener('focusin', onFocus);
    };
}

/**
 * Tab at the end of a dialog goes on to what is behind it, where keys would change the note. This puts the
 * focus at the start of the dialog instead. What opens later, such as a menu or a question, is after the
 * dialog in the document, and keeps the focus.
 */
function bringFocusBack(containerEl: HTMLElement, target: Node | null): void {
    const isBehind = target !== null && target !== containerEl.ownerDocument.body &&
        (containerEl.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
    if (!isBehind) return;
    for (const element of Array.from(containerEl.querySelectorAll<HTMLElement>(FOCUSABLE))) {
        // A hidden one does not take it.
        element.focus({ preventScroll: true });
        if (focusedIn(containerEl)) return;
    }
}
