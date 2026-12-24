import { Component } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { SourcePart } from './sourceBlocks';

import { createPlaceholderSource } from './placeholderSource';
import { DefinitionRenderer, ReadingTableRenderer } from './readingTableRenderer';
import { RenderedNotes, getNoteReferences } from './renderedNotes';
import { createFragmentSource, getTableSource, hasBlockSyntax } from './tableSource';

/** Tables and other blocks in a part of a document which another renderer takes out of its context. */
export interface FragmentTables {
    /** The part with placeholders in place of its blocks. */
    source: string;
    insert: (root: HTMLElement, component: Component) => Promise<void>;
}

/** Find the blocks in a part of a document, such as the body of a definition. */
export function prepareFragmentTables(
    part: SourcePart,
    context: ReadingModeContext,
    renderDefinitions: DefinitionRenderer
): FragmentTables | undefined {
    if (!hasBlockSyntax(context.config)) {
        return undefined;
    }
    const documentText = context.fullSource ?? context.sectionInfo?.text ?? part.text;
    const source = createFragmentSource(
        part,
        getTableSource(documentText, context.config),
        context.config
    );
    const { blocks, lines } = source;
    if (blocks.length === 0) {
        return undefined;
    }
    return {
        source: createPlaceholderSource(
            lines,
            { lineStart: 0, lineEnd: lines.length - 1 },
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
                    getNoteReferences(preview).find(note => note.label === label)?.element ?? null),
                renderDefinitions
            );
            renderer.insertBlocks(root, blocks);
            await renderer.whenRendered();
        }
    };
}
