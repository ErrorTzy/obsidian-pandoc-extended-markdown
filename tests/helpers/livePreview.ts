import type { PandocExtendedMarkdownSettings } from '../../src/shared/types/settingsTypes';

import { PluginStateManager } from '../../src/core/state/pluginStateManager';
import { ProcessingPipeline } from '../../src/live-preview/pipeline/ProcessingPipeline';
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
    /** Where the cursor is, instead of below the text. */
    cursor?: number;
    /** One-based numbers of lines which are shown as tables. */
    tableLines?: ReadonlySet<number>;
}

/** Get what Live Preview shows for a text, except for what Obsidian renders on its own. */
export function showLivePreview(text: string, { settings, cursor, tableLines }: ShowOptions = {}): ShownLine[] {
    const view = createRenderedView(text);
    if (cursor !== undefined) {
        view.dispatch({ selection: { anchor: cursor } });
    }
    const pipeline = new ProcessingPipeline(new PluginStateManager());
    const shown = text.split('\n').map((line): ShownLine => ({ text: line, classes: [] }));
    const decorations = listDecorations(pipeline.process(view, normalizeSettings(settings ?? {}), tableLines));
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
    return shown;
}
