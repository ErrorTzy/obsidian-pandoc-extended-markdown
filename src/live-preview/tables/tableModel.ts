import { Annotation, EditorState, Facet, StateEffect } from '@codemirror/state';

import type { TableRenderContext } from '../../shared/rendering/tableContentRenderer';
import type { DocumentTable } from '../../shared/document/documentTables';

/** What a table is rendered from. */
export interface TableViewContent {
    located: DocumentTable;
    /** Source of the table, whose first line may begin with a list marker. */
    sourceLines: readonly string[];
    context: TableRenderContext;
}

/** A table which this plugin can render, also while its source or Obsidian's own table is shown. */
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

/** All tables of the document in the order of their lines. */
export const renderedTables = Facet.define<readonly RenderedTable[], readonly RenderedTable[]>({
    combine: values => values[0] ?? []
});

/** Marks a change which comes from the editor of a cell. */
export const cellEdit = Annotation.define<boolean>();

/** Shows the source of the table which starts at a document offset. */
export const showTableSource = StateEffect.define<number>();

/** Find the table which contains a line, unless Obsidian shows it. */
export function findTableAtLine(state: EditorState, line: number): RenderedTable | null {
    return state.facet(renderedTables).find(({ startLine, endLine, isNative }) =>
        !isNative && startLine <= line && line <= endLine) ?? null;
}
