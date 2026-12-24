import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { DivContent } from './sectionSplitter';
import type { SourceDivs } from './sourceDivs';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { isPrintedDocument, wrapPrintedBlock } from '../../pipeline/shownSource';
import { getDocumentLines } from '../../utils/documentAnalysis';
import { createFencedDivElement } from './rendering';
import { SectionLines } from './sectionLines';
import { SectionSplitter } from './sectionSplitter';
import { readSourceDivs } from './sourceDivs';

const FOOTNOTES = 'section.footnotes';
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
    const lines = getTextLines(text, config);
    const isPrinted = isPrintedDocument(element);
    const footnotes = Array.from(element.children)
        .filter(child => child.matches(FOOTNOTES) || child.querySelector(`:scope > ${FOOTNOTES}`));
    const nodes = Array.from(element.childNodes)
        .filter(node => !footnotes.includes(node as Element))
        .flatMap(node => isPrinted && isWrapper(node) ? Array.from(node.childNodes) : [node]);

    element.replaceChildren();
    new SectionSplitter(
        new StaticContent(element, source, isPrinted),
        new SectionLines(lines, 0, lines.length - 1),
        Array.from(source.fences.keys())
    ).split(nodes, 0);
    element.append(...footnotes);
}

/** Shows the blocks of a note in the divs which are open there. */
class StaticContent implements DivContent {
    private readonly openDivs: HTMLElement[] = [];

    constructor(
        private readonly root: HTMLElement,
        private readonly source: SourceDivs,
        private readonly isPrinted: boolean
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
        const { attributes: { id, classes }, depth, reference, title } = div;
        const { block, content } =
            createFencedDivElement(id, classes, depth + 1, title, reference.blockTitleText);
        this.add(block);
        this.openDivs.push(content);
    }
}

/** Get the lines of a note, without those which look like fences or comments in code. */
function getTextLines(text: string, config: ProcessorConfig): string[] {
    const documentLines = getDocumentLines(text);
    const textLines = new Set<number>();
    walkPandocBlocks(createDocumentLines(documentLines), createTableOptions(config), {
        onInlines: ({ lines }, start, end) =>
            lines.slice(start, end + 1).forEach(({ line }) => textLines.add(line)),
        onFencedDiv: ({ lines }, index) => void textLines.add(lines[index].line)
    });
    return documentLines.map((line, index) =>
        textLines.has(index) || !FENCE_OR_COMMENT.test(line) ? line : '');
}

/** Whether a node is what Obsidian puts around each block of a printed note. */
function isWrapper(node: Node): boolean {
    return node.nodeName === 'DIV' && (node as Element).attributes.length === 0;
}
