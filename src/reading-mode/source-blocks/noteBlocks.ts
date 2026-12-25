import { MarkdownRenderChild } from 'obsidian';

import type { ReadingModeContext } from '../pipeline/context';
import type { ParsedSource } from './parsedSource';

import { createDocumentRenderer } from './documentRenderer';
import { RenderedNotes } from './renderedNotes';
import { createFragmentSource } from './parsedSource';

const BACK_REFERENCE = 'a.footnote-backref';

/**
 * Render the footnotes with tables or other blocks again. Obsidian renders all notes at the end
 * of a document, where only a reference tells which source a note belongs to.
 */
export function renderNoteBlocks(
    footnotes: HTMLElement,
    source: ParsedSource,
    context: ReadingModeContext,
    findReference: (label: string) => HTMLElement | null
): Promise<void> | void {
    const loading = source.notes.flatMap(({ label, line, text }) => {
        const id = findReference(label)?.querySelector('a')?.getAttribute('href')?.slice(1);
        const item = Array.from(footnotes.querySelectorAll('li'))
            .find(note => id !== undefined && note.id === id);
        const wait = item && renderNote(
            item,
            createFragmentSource({ text, firstLine: line, inList: false }, source, context.config),
            context,
            findReference
        );
        return wait ? [wait] : [];
    });
    if (loading.length > 0) {
        return Promise.all(loading).then(() => undefined);
    }
}

function renderNote(
    item: HTMLElement,
    source: ParsedSource,
    context: ReadingModeContext,
    findReference: (label: string) => HTMLElement | null
): Promise<void> | void {
    const component = new MarkdownRenderChild(item);
    context.postProcessorContext.addChild(component);
    const renderer = createDocumentRenderer(
        context,
        source,
        component,
        new RenderedNotes(Array.from(item.childNodes), findReference),
        context.sectionInfo?.lineStart
    );
    const backReferences = Array.from(item.querySelectorAll(BACK_REFERENCE));
    renderer.renderAll(content => {
        item.replaceChildren(content);
        // Like Pandoc, put the way back in the last paragraph, or after another block.
        const lastBlock = item.lastElementChild;
        (lastBlock?.tagName === 'P' ? lastBlock : item).append(...backReferences);
    });
    return renderer.whenLateContentRendered(item, source.blocks);
}
