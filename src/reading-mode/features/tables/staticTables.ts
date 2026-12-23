import { MarkdownRenderChild } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { SectionProcessor } from './regionRenderer';

import { EMBED_SELECTOR, PRINT_SELECTOR, readShownSource } from '../../pipeline/shownSource';
import { getElementNodes } from '../../utils/domUtils';
import { createDocumentRenderer } from './documentRenderer';
import { renderNoteTables } from './noteTables';
import { RenderedNotes, getNoteReferences } from './renderedNotes';
import { getTableSource } from './tableSource';

const DOCUMENT_SELECTOR = '.markdown-preview-view';
/** Every table has dashes or pipes, unless Obsidian made rules or tables of them. */
const POSSIBLE_TABLE = /--|\||\+[-=:]/;

/** Whether an element shows a whole note at once, as in an embed or a PDF. */
export function mayContainStaticTables({ element }: ReadingModeContext): boolean {
    return element.matches(DOCUMENT_SELECTOR) &&
        (element.querySelector('table, hr') !== null ||
            POSSIBLE_TABLE.test(element.textContent ?? ''));
}

/**
 * Render the tables of a note which Obsidian rendered without telling the source
 * of its blocks. The whole note is rendered again from the source of its file.
 */
export async function processStaticDocument(
    context: ReadingModeContext,
    runPipeline: SectionProcessor
): Promise<void> {
    const { element, postProcessorContext } = context;
    const text = context.shownSource ?? await readShownSource(context);
    const source = text === undefined ? null : getTableSource(text, context.config);
    if (!source || (source.blocks.length === 0 && source.notes.length === 0)) {
        runPipeline(context);
        return;
    }

    const isPrinted = !element.closest(EMBED_SELECTOR) && element.closest(PRINT_SELECTOR) !== null;
    const originals = getElementNodes(Array.from(element.childNodes));
    // A printed note may begin with its name. Its blocks are wrapped, unlike the name
    // and the blocks of notes which are embedded in it.
    const title = isPrinted && originals[0]?.tagName === 'H1' ? originals[0] : null;
    const footnotes = originals.find(node =>
        node.matches('section.footnotes') || node.querySelector(':scope > section.footnotes'));
    const references = getNoteReferences(element);
    const component = new MarkdownRenderChild(element);
    postProcessorContext.addChild(component);
    const renderer = createDocumentRenderer(
        context,
        source,
        component,
        new RenderedNotes(originals.filter(node => node !== footnotes))
    );
    const { content, loaded } = renderer.renderSurroundings(
        { lineStart: 0, lineEnd: source.lines.length - 1 },
        source.blocks
    );
    if (!content.hasChildNodes()) {
        await loaded;
    }
    content.querySelector('section.footnotes')?.remove();
    const blocks = getElementNodes(Array.from(content.childNodes));
    element.replaceChildren(
        ...title ? [title] : [],
        ...blocks.map(block => isPrinted ? wrapPrintedBlock(block) : block),
        ...footnotes ? [footnotes] : []
    );
    runPipeline(context);
    renderer.insertBlocks(element, source.blocks);
    await Promise.all([
        renderer.whenRendered(),
        footnotes && renderNoteTables(footnotes, source, context, label =>
            references.find(note => note.label === label)?.element ?? null)
    ]);
}

function wrapPrintedBlock(block: HTMLElement): HTMLElement {
    if (block.tagName === 'HR') {
        return block;
    }
    const wrapper = document.createElement('div');
    wrapper.appendChild(block);
    return wrapper;
}
