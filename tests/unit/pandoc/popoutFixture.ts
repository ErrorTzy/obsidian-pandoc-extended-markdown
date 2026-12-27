/**
 * Moves an element into the document of another window, where Obsidian opens a dialog for a note in a popout
 * window. The global `document` then never has the focus. Returns the document of that window.
 */
export function moveToPopout(element: HTMLElement): Document {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    // The fake timers of a test are those of the main window.
    const { setTimeout, clearTimeout, requestAnimationFrame } = window;
    Object.assign(frame.contentWindow!, { setTimeout, clearTimeout, requestAnimationFrame });
    const popout = frame.contentDocument!;
    popout.body.appendChild(element);
    return popout;
}
