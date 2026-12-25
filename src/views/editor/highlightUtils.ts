// External libraries
import { Editor, MarkdownView } from 'obsidian';

// Constants
import { CSS_CLASSES, UI_CONSTANTS } from '../../core/constants';

interface CodeMirrorViewLike {
    dom?: HTMLElement;
    contentDOM?: HTMLElement;
}

type ExtendedEditor = Editor & {
    cm?: CodeMirrorViewLike;
    cursorCoords?: (force: boolean, mode?: 'local' | 'page') => { top: number } | null;
};

/** Let the line of the cursor flash, which has to be there already. */
export function highlightCursorLine(view: MarkdownView): void {
    const editor = view.editor as ExtendedEditor;
    const editorDom = editor.cm?.dom ?? editor.cm?.contentDOM;
    if (!editorDom) {
        return;
    }
    // The editor only draws a line which it has scrolled to a moment later.
    window.setTimeout(() => {
        const line = editorDom.querySelector<HTMLElement>('.cm-line.cm-active') ??
            findClosestLine(editorDom, editor);
        if (line) {
            flash(line);
        }
    }, UI_CONSTANTS.HIGHLIGHT_DELAY_MS);
}

/** Not all editors mark the active line, but all know where the cursor is. */
function findClosestLine(editorDom: HTMLElement, editor: ExtendedEditor): HTMLElement | null {
    const cursor = editor.cursorCoords?.(true, 'local');
    if (!cursor) {
        return null;
    }
    const { top: editorTop } = editorDom.getBoundingClientRect();
    let closest: HTMLElement | null = null;
    let minDistance = Infinity;
    for (const line of Array.from(editorDom.querySelectorAll<HTMLElement>('.cm-line'))) {
        const distance = Math.abs(line.getBoundingClientRect().top - editorTop - cursor.top);
        if (distance < minDistance) {
            minDistance = distance;
            closest = line;
        }
    }
    return closest;
}

function flash(line: HTMLElement): void {
    line.classList.remove(CSS_CLASSES.CUSTOM_LABEL_HIGHLIGHT);
    // Reading the layout in between starts the animation again.
    void line.offsetWidth;
    line.classList.add(CSS_CLASSES.CUSTOM_LABEL_HIGHLIGHT);
    window.setTimeout(
        () => line.classList.remove(CSS_CLASSES.CUSTOM_LABEL_HIGHLIGHT), UI_CONSTANTS.HIGHLIGHT_DURATION_MS);
}
