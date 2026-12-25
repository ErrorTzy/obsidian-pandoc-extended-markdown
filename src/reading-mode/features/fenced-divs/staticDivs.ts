import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { DocumentDivs } from '../../../shared/document/documentDivs';
import type { ReadingModeContext } from '../../pipeline/context';
import type { DivTarget } from './sectionSplitter';

import { createFencedDivElement } from '../../../shared/rendering/fencedDivElement';
import { walkPandocBlocks } from '../../../shared/blocks/blockWalker';
import { createDocumentLines } from '../../../shared/blocks/sourceLines';
import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { replaceInlineSyntax } from '../../pipeline/inline/inlineReplacement';
import { isPrintWrapper, isPrintedDocument, wrapPrintedBlock } from '../../pipeline/shownSource';
import { FOOTNOTES_SELECTOR } from '../../utils/domUtils';
import { getLineSource, readRenderedLines } from '../../utils/renderedLines';
import { isInEmbed } from '../../utils/sectionContent';
import { divReferences } from './divReferences';
import { SectionLines } from './sectionLines';
import { SectionSplitter, getOwnNodes, getTextContainers } from './sectionSplitter';
import { readSourceDivs } from './sourceDivs';

/** What decides which lines are fences that Obsidian shows. */
const FENCE_OR_COMMENT = /:::|%%/;

/**
 * Show the divs of a note which Obsidian rendered at once, as for a PDF or an embed in one. As
 * it has no sections, the blocks are matched with the source by the order of the fences.
 */
export function showStaticDivs(element: HTMLElement, text: string, config: ProcessorConfig): void {
    const source = readSourceDivs(text, config);
    if (source.divs.length === 0) {
        return;
    }
    const isPrinted = isPrintedDocument(element);
    const footnotes = Array.from(element.children)
        .filter(child => child.matches(FOOTNOTES_SELECTOR) ||
            child.querySelector(`:scope > ${FOOTNOTES_SELECTOR}`));
    const nodes = Array.from(element.childNodes)
        .filter(node => !footnotes.includes(node as Element))
        .flatMap(node =>
            isPrinted && node.nodeType === Node.ELEMENT_NODE && isPrintWrapper(node as Element)
                ? Array.from(node.childNodes)
                : [node]);

    element.replaceChildren();
    splitAtFences(
        nodes, getTextLines(source.shownLines, config), source, new StaticContent(element, source, isPrinted));
    element.append(...footnotes);
}

/**
 * Show the divs of an element without a source, such as a callout in the editor or what another
 * plugin renders. Its text is read like a source, except in quotes and lists, which have their own.
 */
export function showDivsInText(context: ReadingModeContext): void {
    const { config, divLabels, element } = context;
    if (!element.textContent?.includes(':::')) {
        return;
    }
    const ownLabels = new Map<string, FencedDivReference>();
    const containers = new Set(Array.from(element.querySelectorAll('p'))
        .filter(paragraph => paragraph.textContent?.includes(':::') && !isInEmbed(paragraph, element))
        .map(({ parentElement }) => parentElement as HTMLElement));
    containers.forEach(container => {
        const text = Array.from(container.children, readBlockSource).join('\n\n');
        const source = readSourceDivs(text, config);
        if (source.divs.length > 0) {
            const nodes = Array.from(container.childNodes);
            container.replaceChildren();
            splitAtFences(nodes, source.shownLines, source, new StaticContent(container, source, false, divLabels));
            source.labels.forEach((reference, label) => ownLabels.set(label, reference));
        }
    });
    if (ownLabels.size > 0) {
        replaceInlineSyntax({ ...context, divLabels: new Map([...ownLabels, ...divLabels]) }, [divReferences]);
    }
}

function splitAtFences(
    nodes: readonly Node[],
    lines: readonly string[],
    { fences }: DocumentDivs,
    content: DivTarget
): void {
    new SectionSplitter(content, new SectionLines(lines, 0, lines.length - 1), Array.from(fences.keys()))
        .split(nodes, 0);
}

/** Shows blocks in the divs which are open there. */
class StaticContent implements DivTarget {
    private readonly openDivs: HTMLElement[] = [];

    constructor(
        private readonly root: HTMLElement,
        private readonly source: DocumentDivs,
        private readonly isPrinted: boolean,
        /** What is known about divs which are only a part of their note here. */
        private readonly noteLabels?: ReadonlyMap<string, FencedDivReference>
    ) {}

    add(node: Node): void {
        const openDiv = this.openDivs[this.openDivs.length - 1];
        const isWrapped = !openDiv && this.isPrinted && node.nodeType === Node.ELEMENT_NODE;
        (openDiv ?? this.root).appendChild(isWrapped ? wrapPrintedBlock(node as HTMLElement) : node);
    }

    applyFence(line: number): void {
        const div = this.source.fences.get(line);
        if (div?.startLine !== line) {
            this.openDivs.pop();
            return;
        }
        const { attributes, depth, title } = div;
        const reference = this.noteLabels?.get(attributes.id ?? '') ?? div.reference;
        const { block, content } = createFencedDivElement({ attributes, depth, reference, title });
        this.add(block);
        this.openDivs.push(content);
    }
}

/** Get the lines of a note, without those which look like fences or comments in code. */
function getTextLines(documentLines: readonly string[], config: ProcessorConfig): string[] {
    const textLines = new Set<number>();
    walkPandocBlocks(createDocumentLines(documentLines), createBlockOptions(config), {
        onInlines: ({ lines }, start, end) =>
            lines.slice(start, end + 1).forEach(({ line }) => textLines.add(line)),
        onFencedDiv: ({ lines }, index) => void textLines.add(lines[index].line)
    });
    return documentLines.map((line, index) =>
        textLines.has(index) || !FENCE_OR_COMMENT.test(line) ? line : '');
}

/** Write a rendered block as Markdown, as far as that matters to the fences in it. */
function readBlockSource(block: Element): string {
    const marker = block.matches('ul, ol') ? '- ' : block.matches('blockquote, .callout') ? '> ' : null;
    if (block.matches('p') || marker === null) {
        return block.matches('p') ? readTextSource(block) : '***';
    }
    return getTextContainers(block).map(container => marker + readTextSource(container)).join('\n');
}

function readTextSource(container: Element): string {
    // Obsidian does not show comments, so that this is code or an escaped character.
    return readRenderedLines(getOwnNodes(container)).map(getLineSource).join('\n').replace(/%%/g, '');
}
