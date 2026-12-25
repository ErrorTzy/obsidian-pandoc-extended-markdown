import { MarkdownRenderChild } from 'obsidian';

import type { ReadingModeContext } from '../pipeline/context';

import { processElement } from '../pipeline/elementPipeline';
import { getPrintedTitle, isPrintedDocument, readShownSource, wrapPrintedBlock } from '../pipeline/shownSource';
import { FOOTNOTES_SELECTOR, getElementNodes } from '../utils/domUtils';
import { createDocumentRenderer } from './documentRenderer';
import { renderNoteBlocks } from './noteBlocks';
import { RenderedNotes, getNoteReferences } from './renderedNotes';
import { getPlacedBlocks } from './sourceBlocks';
import { getParsedSource } from './parsedSource';

/**
 * Render the tables and other blocks of a note which Obsidian rendered without telling the source
 * of its blocks. The whole note is rendered again from its file.
 */
export async function processStaticDocument(unreadContext: ReadingModeContext): Promise<void> {
    const text = unreadContext.shownSource ?? await readShownSource(unreadContext);
    const context = { ...unreadContext, shownSource: text };
    const { element, postProcessorContext } = context;
    const source = text === undefined ? null : getParsedSource(text, context.config);
    if (!source || (source.blocks.length === 0 && source.notes.length === 0)) {
        processElement(context);
        return;
    }

    const isPrinted = isPrintedDocument(element);
    const originals = getElementNodes(Array.from(element.childNodes));
    const title = getPrintedTitle(element);
    const footnotes = originals.find(node =>
        node.matches(FOOTNOTES_SELECTOR) || node.querySelector(`:scope > ${FOOTNOTES_SELECTOR}`));
    const references = getNoteReferences(element);
    const component = new MarkdownRenderChild(element);
    postProcessorContext.addChild(component);
    const renderer = createDocumentRenderer(
        context,
        source,
        component,
        new RenderedNotes(originals.filter(node => node !== footnotes))
    );
    const placedBlocks = getPlacedBlocks(source.blocks);
    const { content, loaded } = renderer.renderSurroundings(
        { lineStart: 0, lineEnd: source.lines.length - 1 }, placedBlocks);
    if (!content.hasChildNodes()) {
        await loaded;
    }
    content.querySelector(FOOTNOTES_SELECTOR)?.remove();
    const blocks = getElementNodes(Array.from(content.childNodes));
    element.replaceChildren(
        ...title ? [title] : [],
        ...blocks.map(block => isPrinted ? wrapPrintedBlock(block) : block),
        ...footnotes ? [footnotes] : []
    );
    processElement(context);
    renderer.insertBlocks(element, placedBlocks);
    await Promise.all([
        renderer.whenRendered(),
        footnotes && renderNoteBlocks(footnotes, source, context, label =>
            references.find(note => note.label === label)?.element ?? null)
    ]);
}
