import { Scope } from 'obsidian';
import type { Modal } from 'obsidian';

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
    app.keymap.pushScope(scope);
    ownerDocument.addEventListener('keydown', onKey);

    return () => {
        app.keymap.popScope(scope);
        ownerDocument.removeEventListener('keydown', onKey);
    };
}
