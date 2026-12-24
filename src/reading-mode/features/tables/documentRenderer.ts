import type { Component } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { RenderedNotes } from './renderedNotes';
import type { TableSource } from './tableSource';

import { DefinitionNotes } from '../definition-lists/definitionNotes';
import { renderDefinitionBlockWithHost } from '../definition-lists/hostRenderer';
import { ReadingTableRenderer } from './readingTableRenderer';

/**
 * Create a renderer for the blocks of a whole document, which include definition
 * lists. Those render the tables in their bodies with a `ReadingTableRenderer` of
 * their own, which therefore cannot depend on them.
 */
export function createDocumentRenderer(
    context: ReadingModeContext,
    source: TableSource,
    component: Component,
    notes: RenderedNotes
): ReadingTableRenderer {
    const fullContext = { ...context, fullSource: source.text };
    return new ReadingTableRenderer(
        fullContext,
        source,
        component,
        notes,
        definitions => renderDefinitionBlockWithHost(
            definitions,
            fullContext,
            new DefinitionNotes(source.document.noteLabels, notes)
        )
    );
}
