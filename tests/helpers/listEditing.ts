import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { createListAutocompletionKeymap } from '../../src/editor-extensions/listAutocompletion';
import {
    DEFAULT_SETTINGS,
    type PandocExtendedMarkdownSettings
} from '../../src/shared/types/settingsTypes';

export type Key = 'Enter' | 'Shift-Enter' | 'Tab' | 'Shift-Tab';

/** Open a text in which `|` is the cursor, or two are the ends of the selection. */
export function open(text: string, extensions: Extension = []): EditorView {
    const [before, selected, after] = text.split('|');
    const anchor = before.length;
    return new EditorView({
        state: EditorState.create({
            doc: after === undefined ? before + selected : before + selected + after,
            selection: { anchor, head: after === undefined ? anchor : anchor + selected.length },
            extensions
        })
    });
}

/** Get the text with the cursor or the selection in it. */
export function show({ state }: EditorView): string {
    const { from, to } = state.selection.main;
    const doc = state.doc.toString();
    return doc.slice(0, from) + '|' + (from === to ? '' : `${doc.slice(from, to)}|`) + doc.slice(to);
}

/** Press a key, and return whether the plugin handled it. */
export function press(view: EditorView, key: Key, settings: Partial<PandocExtendedMarkdownSettings> = {}): boolean {
    const bindings = createListAutocompletionKeymap(() => ({ ...DEFAULT_SETTINGS, ...settings }));
    return bindings.find(binding => binding.key === key)?.run?.(view) ?? false;
}

/** Open a text, press keys, and show the result. */
export function edit(text: string, keys: Key[], settings: Partial<PandocExtendedMarkdownSettings> = {}): string {
    const view = open(text);
    for (const key of keys) {
        press(view, key, settings);
    }
    return show(view);
}
