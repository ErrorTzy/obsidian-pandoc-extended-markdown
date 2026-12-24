import type { Component } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { RenderedNotes } from './renderedNotes';
import type { TableSource } from './tableSource';

import { readDocumentLabels } from '../custom-labels/documentLabels';
import { DefinitionNotes } from '../definition-lists/definitionNotes';
import { renderDefinitionBlockWithHost } from '../definition-lists/hostRenderer';
import {
    SourceNumbering,
    createExampleContext,
    readDocumentExamples
} from '../example-lists/exampleNumbering';
import { ReadingTableRenderer } from './readingTableRenderer';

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
    const { document: { noteLabels }, documentText } = source;
    // The context can be that of an earlier version of the note.
    const currentContext = {
        ...context,
        fullSource: documentText,
        ...createExampleContext(
            SourceNumbering.ofDocument(readDocumentExamples(documentText, config)), config),
        labels: readDocumentLabels(documentText, config)
    };
    return new ReadingTableRenderer(
        currentContext,
        source,
        component,
        notes,
        definitions => renderDefinitionBlockWithHost(
            definitions,
            currentContext,
            new DefinitionNotes(noteLabels, notes)
        ),
        sectionStart
    );
}
