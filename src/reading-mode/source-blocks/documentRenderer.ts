import type { Component } from 'obsidian';

import type { ReadingModeContext } from '../pipeline/context';
import type { RenderedNotes } from './renderedNotes';
import type { ParsedSource } from './parsedSource';

import { readDocumentLabels } from '../features/custom-labels/documentLabels';
import { SourceNumbering, readDocumentExamples } from '../features/example-lists/exampleNumbering';
import { SourceBlockRenderer } from './sourceBlockRenderer';

/** Create a renderer for the blocks of a document, or of a part of it. */
export function createDocumentRenderer(
    context: ReadingModeContext,
    source: ParsedSource,
    component: Component,
    notes: RenderedNotes,
    /** The first line of the section which shows the blocks, if they are in one. */
    sectionStart?: number
): SourceBlockRenderer {
    const { config } = context;
    const { documentText } = source;
    // The context can be that of an earlier version of the note.
    const currentContext = {
        ...context,
        examples: SourceNumbering.ofDocument(readDocumentExamples(documentText, config)),
        labels: readDocumentLabels(documentText, config)
    };
    return new SourceBlockRenderer(
        currentContext,
        source,
        component,
        notes,
        sectionStart
    );
}
