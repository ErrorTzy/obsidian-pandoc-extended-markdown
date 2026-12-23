import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { App, Keymap, editorInfoField } from 'obsidian';

import { handleError } from '../../shared/utils/errorHandler';
import { LINK_TARGET_ATTRIBUTE } from './underlineDecorations';

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Open the links in underlined text which Obsidian's own click handling misses. */
export function createUnderlineLinkHandlers(
    getApp?: () => App | undefined
): ReturnType<typeof EditorView.domEventHandlers> {
    return EditorView.domEventHandlers({
        // Moving the cursor into the link would replace it with its source.
        mousedown: event => getLinkTarget(event) !== null,
        click: (event, view) => {
            const target = getLinkTarget(event);
            if (target === null) {
                return false;
            }
            openLink(target, event, view.state, getApp?.());
            return true;
        }
    });
}

function getLinkTarget(event: MouseEvent): string | null {
    // As for other links, these keys select text instead.
    if (event.button !== 0 || event.altKey || event.shiftKey) {
        return null;
    }
    return (event.target as Element | null)
        ?.closest?.(`[${LINK_TARGET_ATTRIBUTE}]`)
        ?.getAttribute(LINK_TARGET_ATTRIBUTE) || null;
}

function openLink(
    target: string,
    event: MouseEvent,
    state: EditorState,
    app: App | undefined
): void {
    if (URL_SCHEME.test(target)) {
        window.open(target);
        return;
    }
    const sourcePath = state.field(editorInfoField, false)?.file?.path ?? '';
    void app?.workspace
        .openLinkText(decodePath(target), sourcePath, Keymap.isModEvent(event))
        .catch(error => handleError(error, 'Open link in underlined text'));
}

function decodePath(target: string): string {
    try {
        return decodeURI(target);
    } catch {
        return target;
    }
}
