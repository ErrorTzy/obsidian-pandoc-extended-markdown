import type { RenderedLine } from '../../utils/renderedLines';
import type { SectionLines } from './sectionLines';

import { getLineSource, isBlank, joinRenderedLines, readRenderedLines } from '../../utils/renderedLines';
import { isFenceText } from './sectionLines';

const LIST = 'ul, ol';
const TEXT_CONTAINER = 'p, li';
const CONTAINER = `${LIST}, li, blockquote, .callout, .callout-content`;
const OPAQUE = '.internal-embed, table, dl, pre';
/** Blocks in a list item, which come after its own text. */
const BLOCK = `p, ${LIST}, blockquote, .callout, pre, table, dl, div, hr`;

/** Shows the content of a section in the divs which start and end in it. */
export interface DivContent {
    /** Show a node in the innermost open div, or in the section if none is open. */
    add(node: Node): void;
    /** Start or end the div of a fence. */
    applyFence(line: number): void;
}

/** The place of a fence in the text of a list or quote. */
interface FencePlace {
    line: number;
    container: Element;
    before: RenderedLine[];
    after: RenderedLine[];
}

/** Splits the content of a section where its fences are, which it gets in their order. */
export class SectionSplitter {
    /** The lines of fences which were not found yet. */
    private readonly fenceLines: number[];

    constructor(
        private readonly content: DivContent,
        private readonly lines: SectionLines,
        fenceLines: readonly number[]
    ) {
        this.fenceLines = [...fenceLines];
    }

    split(nodes: readonly Node[], startLine: number): void {
        // Fences before the section, which no section has.
        this.applyFences(startLine - 1);
        nodes.forEach(node => this.addBlock(node));
        // Fences which Obsidian does not show at all, for example in a comment.
        this.applyFences(Infinity);
    }

    private addBlock(node: Node): void {
        if (node.nodeType !== Node.ELEMENT_NODE) {
            this.content.add(node);
            return;
        }
        const element = node as HTMLElement;
        if (element.matches('p')) {
            const lines = readRenderedLines(Array.from(element.childNodes));
            this.addLines(lines, element);
            return;
        }
        const line = this.lines.findLineAfterHiddenFence(getFirstLine(element));
        if (line !== null) {
            this.applyFences(line);
        }
        const place = element.matches(CONTAINER) ? this.findFence(element) : null;
        if (place) {
            this.addContainerWithFence(element, place);
        } else {
            this.content.add(element);
        }
    }

    /** Add the lines of a paragraph, of which each part between fences becomes another one. */
    private addLines(lines: readonly RenderedLine[], paragraph: HTMLElement): void {
        const sourceLines = this.lines.findAll(lines.map(getLineSource));
        let part: RenderedLine[] = [];
        const addPart = (): void => {
            if (!part.every(isBlank)) {
                const element = paragraph.cloneNode(false);
                (element as HTMLElement).append(...joinRenderedLines(part));
                this.content.add(element);
            }
            part = [];
        };
        for (const [index, line] of lines.entries()) {
            const sourceLine = sourceLines[index];
            if (sourceLine !== null && this.fenceLines[0] <= sourceLine) {
                addPart();
                if (this.applyFences(sourceLine) === sourceLine) {
                    continue;
                }
            }
            part.push(line);
        }
        addPart();
    }

    /** Start and end the divs of all fences up to a line. Returns the line of the last one. */
    private applyFences(endLine: number): number | undefined {
        let last: number | undefined;
        while (this.fenceLines[0] <= endLine) {
            last = this.fenceLines.shift();
            this.content.applyFence(last as number);
        }
        return last;
    }

    /**
     * Find the fence which ends a list or quote. Obsidian takes it, and any text after it, for
     * another line of the last paragraph.
     */
    private findFence(block: Element): FencePlace | null {
        if (!block.textContent?.includes(':::')) {
            return null;
        }
        for (const container of getTextContainers(block)) {
            const lines = readRenderedLines(getOwnNodes(container));
            for (const [index, text] of lines.map(getLineSource).entries()) {
                const line = isFenceText(text) ? this.lines.findFence(text) : null;
                if (line !== null && this.fenceLines.includes(line)) {
                    return { line, container, before: lines.slice(0, index), after: lines.slice(index + 1) };
                }
            }
        }
        return null;
    }

    private addContainerWithFence(block: HTMLElement, place: FencePlace): void {
        const { container, line, before, after } = place;
        getOwnNodes(container).forEach(node => container.removeChild(node));
        container.prepend(...joinRenderedLines(before));

        const item = block.matches(LIST) ? getRootItem(container, block) : null;
        const hasItemsAfter = Boolean(item?.nextElementSibling);
        this.content.add(item ? splitList(block, item) : block);
        this.applyFences(line);
        this.addLines(after, block.ownerDocument.createElement('p'));
        if (hasItemsAfter) {
            this.addBlock(block);
        }
    }
}

function getFirstLine({ textContent }: Element): string {
    return textContent?.trim().split('\n', 1)[0] ?? '';
}

/** Get the paragraphs and list items in a list or quote whose text can have a fence. */
export function getTextContainers(block: Element): Element[] {
    return Array.from(block.querySelectorAll(TEXT_CONTAINER)).filter(container => !container.closest(OPAQUE));
}

/** Get the text of a paragraph or list item, without the blocks after it. */
export function getOwnNodes(container: Element): Node[] {
    const nodes = Array.from(container.childNodes);
    const end = nodes.findIndex(node =>
        node.nodeType === Node.ELEMENT_NODE && (node as Element).matches(BLOCK));
    return end < 0 ? nodes : nodes.slice(0, end);
}

function getRootItem(element: Element, list: Element): Element | null {
    let item: Element | null = element;
    while (item && item.parentElement !== list) {
        item = item.parentElement;
    }
    return item;
}

/** Move the items after one of them into another list, and return the list before them. */
function splitList(list: Element, lastItem: Element): Element {
    if (!lastItem.nextElementSibling) {
        return list;
    }
    const start = list.cloneNode(false) as Element;
    const items = Array.from(list.children);
    const count = items.indexOf(lastItem) + 1;
    start.append(...items.slice(0, count));
    if (list.nodeName === 'OL') {
        list.setAttribute('start', String((list as HTMLOListElement).start + count));
    }
    return start;
}
