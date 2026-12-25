import { MarkdownRenderChild, MarkdownRenderer } from 'obsidian';

import { CSS_CLASSES } from '../../../core/constants';

import { keepLeadingRule } from '../../../shared/rendering/fragmentStart';
import { ReadingModeContext } from '../../pipeline/types';
import { renderMarkdownFragment } from '../../utils/fragmentRenderer';
import { CellProcessor, createDefinitionProcessors } from '../tables/cellProcessor';
import { FragmentTables, prepareFragmentTables } from '../tables/fragmentTables';
import type { SourcePart } from '../tables/sourceBlocks';
import { processFragmentMarkers } from '../unordered-lists/markerPreviews';

import type { DefinitionNotes } from './definitionNotes';
import { PandocDefinitionListBlock } from '../../../shared/utils/definitionListParser';
import { markLineBreaks, restoreLineBreaks } from './lineBreaks';
import { renderPandocDefinitionListBlock } from './sourceRenderer';

interface PendingInlineFragment {
    anchor: Comment;
    extractListItem: boolean;
    /** Processes the syntax of this plugin, before line breaks are removed. */
    process: CellProcessor;
    /** Marks the line breaks which are kept, if others are removed. */
    lineBreakMark?: string;
    source: string;
    tables?: FragmentTables;
    unwrapSingleParagraph: boolean;
}

/** Build definition-list structure while delegating every inline fragment to Obsidian. */
export async function renderDefinitionBlockWithHost(
    block: PandocDefinitionListBlock,
    context: ReadingModeContext,
    notes: DefinitionNotes | null
): Promise<HTMLElement | null> {
    if (!context.app || typeof MarkdownRenderer?.render !== 'function') {
        return null;
    }

    const pending: PendingInlineFragment[] = [];
    const { processTerm, processBody } = createDefinitionProcessors(context, block);
    const list = renderPandocDefinitionListBlock(
        block,
        context.renderContext,
        (target, source) =>
            queueFragment(target, notes?.prepare(source) ?? source, true, pending, processTerm),
        (target, source, _renderContext, unwrapSingleParagraph) =>
            queueDefinitionBodyFragment(
                target,
                source,
                unwrapSingleParagraph,
                pending,
                processBody,
                context,
                notes
            )
    );
    const child = new MarkdownRenderChild(list);
    context.postProcessorContext.addChild?.(child);

    try {
        await Promise.all(pending.map(fragment =>
            renderInlineFragment(fragment, context, child)
        ));
        notes?.restore(list);
        return list;
    } catch {
        child.unload();
        return null;
    }
}

function queueFragment(
    target: HTMLElement,
    source: string,
    unwrapSingleParagraph: boolean,
    pending: PendingInlineFragment[],
    process: CellProcessor
): void {
    const anchor = target.ownerDocument.createComment('pem-inline-fragment');
    target.appendChild(anchor);
    pending.push({
        anchor,
        extractListItem: false,
        process,
        source,
        unwrapSingleParagraph
    });
}

function queueDefinitionBodyFragment(
    target: HTMLElement,
    part: SourcePart,
    unwrapSingleParagraph: boolean,
    pending: PendingInlineFragment[],
    process: CellProcessor,
    context: ReadingModeContext,
    notes: DefinitionNotes | null
): void {
    const tables = prepareFragmentTables(part, context, definitions =>
        renderDefinitionBlockWithHost(definitions, context, notes));
    const surroundings = tables?.source ?? part.text;
    const { source, mark } = markLineBreaks(notes?.prepare(surroundings) ?? surroundings);
    const lines = source.split('\n');
    const wrappedSource = [
        `- ${keepLeadingRule(lines[0])}`,
        ...lines.slice(1).map(line => `  ${line}`)
    ].join('\n');
    const anchor = target.ownerDocument.createComment('pem-definition-body-fragment');
    target.appendChild(anchor);
    pending.push({
        anchor,
        extractListItem: true,
        lineBreakMark: mark,
        process,
        source: wrappedSource,
        tables,
        unwrapSingleParagraph
    });
}

async function renderInlineFragment(
    fragment: PendingInlineFragment,
    context: ReadingModeContext,
    child: MarkdownRenderChild
): Promise<void> {
    if (!fragment.source) {
        fragment.anchor.remove();
        return;
    }

    const target = document.createElement('div');
    await renderMarkdownFragment(fragment.source, target, context, child);
    processFragmentMarkers(target, fragment.source, context.config);
    const renderedNodes = processRenderedNodes(fragment, target);
    const nodes = fragment.lineBreakMark
        ? finishRenderedNodes(renderedNodes, fragment.lineBreakMark)
        : renderedNodes;
    if (nodes.length === 0 && fragment.source.trim()) {
        throw new Error('MarkdownRenderer returned no inline definition content');
    }
    const content = document.createElement('div');
    content.append(...nodes);
    // Tables come last, as their cells are complete.
    await fragment.tables?.insert(content, child);
    fragment.anchor.replaceWith(...Array.from(content.childNodes));
}

/** Get the content of a fragment along with the syntax which only this plugin knows. */
function processRenderedNodes(
    { extractListItem, process, unwrapSingleParagraph }: PendingInlineFragment,
    target: HTMLElement
): Node[] {
    const nodes = extractListItem ? getRenderedListItemNodes(target) : getMeaningfulNodes(target);
    const firstBlock = nodes.findIndex(isBlockElement);
    const text = firstBlock < 0 ? nodes : nodes.slice(0, firstBlock);
    const content = document.createElement('div');
    content.append(...nodes);
    // Extended lists are only recognized in a paragraph, whose lines are still separate.
    const paragraph = document.createElement('p');
    if (text.length > 0) {
        paragraph.append(...text);
        content.prepend(paragraph);
    }
    process(content);
    const isOnlyParagraph = content.childNodes.length === 1 && isParagraph(content.childNodes[0]);
    const isItem = content.firstElementChild?.classList.contains(CSS_CLASSES.CUSTOM_LABEL_ITEM);
    if (unwrapSingleParagraph && !isItem && (isOnlyParagraph || content.contains(paragraph))) {
        content.firstChild?.replaceWith(...Array.from(content.firstChild.childNodes));
    }
    return Array.from(content.childNodes);
}

/** Make what Obsidian rendered the same as what Pandoc writes. */
function finishRenderedNodes(nodes: Node[], lineBreakMark: string): Node[] {
    const fragment = document.createDocumentFragment();
    fragment.append(...nodes);
    restoreLineBreaks(fragment, lineBreakMark);
    normalizePandocListStructure(fragment);
    return Array.from(fragment.childNodes);
}

/** Normalize the host renderer's list DOM to the structure emitted by Pandoc's HTML writer. */
function normalizePandocListStructure(fragment: DocumentFragment): void {
    fragment.querySelectorAll('ol').forEach(list => {
        if (!list.hasAttribute('type')) {
            list.setAttribute('type', '1');
        }
    });

    fragment.querySelectorAll('ul').forEach(list => {
        const taskItems = Array.from(list.children)
            .filter((child): child is HTMLLIElement => child.tagName === 'LI')
            .filter(item => findTaskCheckbox(item) !== null);
        if (taskItems.length === 0) {
            return;
        }

        list.classList.add('task-list');
        taskItems.forEach(wrapTaskItemContentInLabel);
    });
}

function findTaskCheckbox(item: HTMLLIElement): HTMLInputElement | null {
    return item.querySelector<HTMLInputElement>(
        ':scope > input[type="checkbox"], :scope > label > input[type="checkbox"], ' +
        ':scope > p > input[type="checkbox"], :scope > p > label > input[type="checkbox"]'
    );
}

function wrapTaskItemContentInLabel(item: HTMLLIElement): void {
    const checkbox = findTaskCheckbox(item);
    const container = checkbox?.parentElement;
    if (!checkbox || !container || container.tagName === 'LABEL') {
        return;
    }

    const label = document.createElement('label');
    container.insertBefore(label, checkbox);
    let node: Node | null = checkbox;
    while (node) {
        const nextNode: Node | null = node.nextSibling as Node | null;
        if (node !== checkbox && isBlockElement(node)) {
            break;
        }
        label.appendChild(node);
        node = nextNode;
    }
}

function getRenderedListItemNodes(target: HTMLElement): Node[] {
    const meaningful = getMeaningfulNodes(target);
    const list = meaningful.length === 1 && isList(meaningful[0])
        ? meaningful[0]
        : null;
    const items = list
        ? Array.from(list.children).filter(child => child.tagName === 'LI')
        : [];
    return items.length === 1 ? getMeaningfulNodes(items[0]) : [];
}

/** Leave out whitespace around blocks, but not that between words with formatting. */
function getMeaningfulNodes(target: ParentNode): Node[] {
    return Array.from(target.childNodes).filter(node =>
        node.nodeType !== Node.TEXT_NODE || Boolean(node.textContent?.trim()) ||
        [node.previousSibling, node.nextSibling].every(sibling =>
            sibling !== null && !isBlockElement(sibling))
    );
}

function isParagraph(node: Node): node is HTMLParagraphElement {
    return node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'P';
}

function isList(node: Node): node is HTMLOListElement | HTMLUListElement {
    return node.nodeType === Node.ELEMENT_NODE &&
        ((node as Element).tagName === 'UL' || (node as Element).tagName === 'OL');
}

function isBlockElement(node: Node): boolean {
    return node.nodeType === Node.ELEMENT_NODE && [
        'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DETAILS', 'DIV', 'DL',
        'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2',
        'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'MAIN', 'NAV', 'OL', 'P',
        'PRE', 'SECTION', 'TABLE', 'UL'
    ].includes((node as Element).tagName);
}
