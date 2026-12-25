import type { PandocExtendedMarkdownSettings } from '../../src/shared/types/settingsTypes';

import { EditorSelection, EditorState, SelectionRange } from '@codemirror/state';
import { App, Component } from 'obsidian';
import { createDecorations } from '../../src/live-preview/decorations/createDecorations';
import { normalizeSettings } from '../../src/shared/types/settingsTypes';
import { createRenderedView, listDecorations } from './codemirror';

export interface ShownLine {
    /** The text of the line, with that of widgets in guillemets. */
    text: string;
    /** The classes of the line element. */
    classes: string[];
}

interface ShowOptions {
    settings?: Partial<PandocExtendedMarkdownSettings>;
    /** Where the cursor or the selection is, instead of below the text. */
    cursor?: number | SelectionRange[];
}

/** Get what Live Preview shows for a text, except for what Obsidian renders on its own. */
export function showLivePreview(text: string, { settings, cursor }: ShowOptions = {}): ShownLine[] {
    const view = createRenderedView(text, { extensions: EditorState.allowMultipleSelections.of(true) });
    if (cursor !== undefined) {
        const ranges = typeof cursor === 'number' ? [EditorSelection.cursor(cursor)] : cursor;
        view.dispatch({ selection: EditorSelection.create(ranges) });
    }
    const shown = view.state.doc.toJSON().map((line): ShownLine => ({ text: line, classes: [] }));
    const decorations = listDecorations(
        createDecorations(view, normalizeSettings(settings ?? {}), { app: new App(), component: new Component() }));
    // From the end, so that the positions of the other decorations stay the same.
    for (const { from, to, spec } of decorations.reverse()) {
        const line = view.state.doc.lineAt(from);
        const shownLine = shown[line.number - 1];
        if (spec.inclusive === false) {
            const widget = spec.widget?.toDOM(view).textContent ?? '';
            shownLine.text = `${shownLine.text.slice(0, from - line.from)}«${widget}»${shownLine.text.slice(to - line.from)}`;
        } else if (from === to && spec.class) {
            shownLine.classes.unshift(...spec.class.split(' '));
        }
    }
    view.destroy();
    // The editor has an empty line below the text.
    return shown.slice(0, -1);
}
