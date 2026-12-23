import { MarkdownRenderChild } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { TableSource } from './tableSource';

import { styleContentOfSource } from '../text-styles/textStyles';
import { ReadingTableRenderer } from './readingTableRenderer';
import { RenderedNotes } from './renderedNotes';
import { createFragmentSource } from './tableSource';

const BACK_REFERENCE = 'a.footnote-backref';

/**
 * Render the footnotes with tables again. Obsidian renders all notes at the end
 * of a document, where only a reference tells which source a note belongs to.
 */
export function renderNoteTables(
    footnotes: HTMLElement,
    source: TableSource,
    context: ReadingModeContext,
    findReference: (label: string) => HTMLElement | null
): Promise<void> | void {
    const loading = source.notes.flatMap(({ label, text }) => {
        const id = findReference(label)?.querySelector('a')?.getAttribute('href')?.slice(1);
        const item = Array.from(footnotes.querySelectorAll('li'))
            .find(note => id !== undefined && note.id === id);
        const wait = item && renderNote(
            item,
            createFragmentSource(text, source, context.config),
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
    const renderer = new ReadingTableRenderer(
        context,
        source,
        component,
        new RenderedNotes(Array.from(item.childNodes), findReference)
    );
    const blocks = source.blocks.filter(({ content }) => 'table' in content);
    const { content } = renderer.renderSurroundings(
        { lineStart: 0, lineEnd: source.lines.length - 1 },
        blocks
    );
    const backReferences = Array.from(item.querySelectorAll(BACK_REFERENCE));
    item.replaceChildren(...Array.from(content.childNodes));
    renderer.processContent(item);
    styleContentOfSource(item, source.text, context.config);
    renderer.insertBlocks(item, blocks);
    // Like Pandoc, put the way back in the last paragraph, or after another block.
    const lastBlock = item.lastElementChild;
    (lastBlock?.tagName === 'P' ? lastBlock : item).append(...backReferences);
    return renderer.whenLateContentRendered(item, blocks);
}
