/** Fewer changes take less time than laying out an element again. */
const MIN_PREPARED_CHANGES = 50;

/** Elements which load their content again when they are put back. */
const RELOADED_CONTENT_SELECTOR = 'iframe, object, embed, video, audio, webview';

/** Obsidian lets the browser find out the direction of each paragraph. */
const AUTOMATIC_DIRECTION_SELECTOR = '[dir="auto"]';

/**
 * Change the content of an element many times. Browsers do some work for each single change,
 * which takes long in a paragraph with thousands of nodes:
 * - An element with `dir="auto"` gets its direction from its text, which is then read again.
 * - In the document, all style rules which depend on other elements, such as those with
 *   `:has()`, are checked again.
 * The element has neither until all changes are made.
 */
export function changeManyNodes<T>(element: Element, changeCount: number, change: () => T): T {
    if (changeCount < MIN_PREPARED_CHANGES) {
        return change();
    }
    const directed = [element, ...Array.from(element.querySelectorAll(AUTOMATIC_DIRECTION_SELECTOR))]
        .filter(candidate => candidate.matches(AUTOMATIC_DIRECTION_SELECTOR));
    const position = element.isConnected && !element.querySelector(RELOADED_CONTENT_SELECTOR)
        ? document.createComment('')
        : null;
    if (position) {
        element.replaceWith(position);
    }
    directed.forEach(candidate => candidate.removeAttribute('dir'));
    try {
        return change();
    } finally {
        directed.forEach(candidate => candidate.setAttribute('dir', 'auto'));
        position?.replaceWith(element);
    }
}
