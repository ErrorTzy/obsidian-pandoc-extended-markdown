import { MarkdownRenderChild } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { TableSource } from './tableSource';

import { markEscapedBlocks } from '../../../shared/textStyles/escapedText';
import { styleContentOfSource } from '../text-styles/textStyles';
import { createDocumentRenderer } from './documentRenderer';
import { RenderedNotes } from './renderedNotes';
import { createFragmentSource } from './tableSource';

const BACK_REFERENCE = 'a.footnote-backref';

/**
 * Render the footnotes with tables or other blocks again. Obsidian renders all notes at the end
 * of a document, where only a reference tells which source a note belongs to.
 */
export function renderNoteTables(
    footnotes: HTMLElement,
    source: TableSource,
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
    source: TableSource,
    context: ReadingModeContext,
    findReference: (label: string) => HTMLElement | null
): Promise<void> | void {
    const component = new MarkdownRenderChild(item);
    context.postProcessorContext.addChild(component);
    const renderer = createDocumentRenderer(
        context,
        source,
        component,
        new RenderedNotes(Array.from(item.childNodes), findReference)
    );
    const { blocks } = source;
    const { content } = renderer.renderSurroundings(
        { lineStart: 0, lineEnd: source.lines.length - 1 },
        blocks
    );
    const backReferences = Array.from(item.querySelectorAll(BACK_REFERENCE));
    item.replaceChildren(...Array.from(content.childNodes));
    markEscapedBlocks(item, source.text, source.options);
    renderer.processContent(item);
    styleContentOfSource(item, source.text, context.config);
    renderer.insertBlocks(item, blocks);
    // Like Pandoc, put the way back in the last paragraph, or after another block.
    const lastBlock = item.lastElementChild;
    (lastBlock?.tagName === 'P' ? lastBlock : item).append(...backReferences);
    return renderer.whenLateContentRendered(item, blocks);
}
