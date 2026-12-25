import type { Component } from 'obsidian';

import type { ReadingModeContext } from '../pipeline/context';
import type { RenderedNotes } from './renderedNotes';
import type { TableSource } from './parsedSource';

import { readDocumentLabels } from '../features/custom-labels/documentLabels';
import { SourceNumbering, readDocumentExamples } from '../features/example-lists/exampleNumbering';
import { ReadingTableRenderer } from './sourceBlockRenderer';

/** Create a renderer for the blocks of a document, or of a part of it. */
export function createDocumentRenderer(
    context: ReadingModeContext,
    source: TableSource,
    component: Component,
    notes: RenderedNotes,
    /** The first line of the section which shows the blocks, if they are in one. */
    sectionStart?: number
): ReadingTableRenderer {
    const { config } = context;
    const { documentText } = source;
    // The context can be that of an earlier version of the note.
    const currentContext = {
        ...context,
        examples: SourceNumbering.ofDocument(readDocumentExamples(documentText, config)),
        labels: readDocumentLabels(documentText, config)
    };
    return new ReadingTableRenderer(
        currentContext,
        source,
        component,
        notes,
        sectionStart
    );
}
