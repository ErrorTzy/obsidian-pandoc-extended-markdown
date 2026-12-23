import { Annotation, EditorState, Facet, StateEffect } from '@codemirror/state';

import type { TableViewContent } from './tableView';

/** A table which this plugin renders. */
export interface RenderedTable extends TableViewContent {
    /** One-based numbers of the first and last line. */
    startLine: number;
    endLine: number;
    /** Offsets of the start of the first line and the end of the last line. */
    from: number;
    to: number;
    /** Whether the source is shown instead of the rendered table. */
    showsSource: boolean;
    /** Whether Obsidian's own table editor shows the same table. */
    isNative: boolean;
}

/** All tables of the document which this plugin could render, in document order. */
export const renderedTables = Facet.define<readonly RenderedTable[], readonly RenderedTable[]>({
    combine: values => values[0] ?? []
});

/** Marks a change which comes from the editor of a cell. */
export const cellEdit = Annotation.define<boolean>();

/** Shows the source of the table which starts at a document offset. */
export const showTableSource = StateEffect.define<number>();

/** Find the rendered table which contains a line. */
export function findTableAtLine(state: EditorState, line: number): RenderedTable | null {
    return state.facet(renderedTables).find(({ startLine, endLine, isNative }) =>
        !isNative && startLine <= line && line <= endLine) ?? null;
}
