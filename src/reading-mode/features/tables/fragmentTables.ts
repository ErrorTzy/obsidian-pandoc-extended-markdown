import { Component } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';

import { createPlaceholderSource } from './placeholderSource';
import { ReadingTableRenderer } from './readingTableRenderer';
import { RenderedNotes, getNoteReferences } from './renderedNotes';
import { createFragmentSource, getTableSource, hasTableSyntax } from './tableSource';

/** Tables in a part of a document which another renderer takes out of its context. */
export interface FragmentTables {
    /** The part with placeholders in place of its tables. */
    source: string;
    insert: (root: HTMLElement, component: Component) => Promise<void>;
}

/** Find the tables of a source fragment, such as the body of a definition. */
export function prepareFragmentTables(
    fragment: string,
    context: ReadingModeContext
): FragmentTables | undefined {
    if (!hasTableSyntax(context.config)) {
        return undefined;
    }
    const documentText = context.fullSource ?? context.sectionInfo?.text ?? fragment;
    const source = createFragmentSource(
        fragment,
        getTableSource(documentText, context.config),
        context.config
    );
    const blocks = source.blocks.filter(({ content }) => 'table' in content);
    if (blocks.length === 0) {
        return undefined;
    }
    return {
        source: createPlaceholderSource(
            source.lines,
            { lineStart: 0, lineEnd: source.lines.length - 1 },
            blocks
        ),
        insert: async (root, component) => {
            const preview = context.element.closest<HTMLElement>('.markdown-preview-section') ??
                context.element;
            const renderer = new ReadingTableRenderer(
                context,
                source,
                component,
                new RenderedNotes([], label =>
                    getNoteReferences(preview).find(note => note.label === label)?.element ?? null)
            );
            renderer.insertBlocks(root, blocks);
            await renderer.whenRendered();
        }
    };
}
