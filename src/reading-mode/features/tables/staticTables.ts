import { App, MarkdownRenderChild, parseLinktext, resolveSubpath } from 'obsidian';

import type { ReadingModeContext } from '../../pipeline/types';
import type { SectionProcessor } from './regionRenderer';

import { readFullSourceText } from '../../pipeline/sourceText';
import { getElementNodes } from '../../utils/domUtils';
import { createDocumentRenderer } from './documentRenderer';
import { renderNoteTables } from './noteTables';
import { RenderedNotes, getNoteReferences } from './renderedNotes';
import { getTableSource } from './tableSource';

const DOCUMENT_SELECTOR = '.markdown-preview-view';
const EMBED_SELECTOR = '.internal-embed';
const PRINT_SELECTOR = '.print';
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
    const { element, app, sourcePath, postProcessorContext } = context;
    const fileText = await readFullSourceText(sourcePath, app);
    const text = fileText === undefined ? null : getShownText(fileText, context);
    const source = text === null ? null : getTableSource(text, context.config);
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

/** An embed can show one heading or block of its note, and other views any part of it. */
function getShownText(
    text: string,
    { element, app, sourcePath }: ReadingModeContext
): string | null {
    const embed = element.closest(EMBED_SELECTOR);
    if (!embed && !element.closest(PRINT_SELECTOR)) {
        return null;
    }
    const link = embed?.getAttribute('src');
    const subpath = link ? parseLinktext(link).subpath : '';
    if (!subpath) {
        return text;
    }
    const cache = (app as App | undefined)?.metadataCache.getCache(sourcePath);
    const target = cache ? resolveSubpath(cache, subpath) : null;
    return target ? text.slice(target.start.offset, target.end?.offset) : null;
}
