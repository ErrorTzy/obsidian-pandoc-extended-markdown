import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { DocumentDiv } from '../../../shared/document/documentDivs';
import type { DivTarget } from './sectionSplitter';

import { CSS_CLASSES } from '../../../core/constants';
import { createFencedDivElement } from '../../../shared/rendering/fencedDivElement';
import {
    getCurrentNode,
    getLineElements,
    isInEmbed,
    markSection,
    moveSectionContent,
    returnSectionContent,
    shiftLines
} from '../../utils/sectionContent';
import { SectionLines } from './sectionLines';
import { SectionSplitter } from './sectionSplitter';

/** A section of a note which is in a div, at least in part. */
export interface DivSection {
    element: HTMLElement;
    startLine: number;
    endLine: number;
    /** The lines of the fences in the section, and of those before it which no section has. */
    fenceLines: readonly number[];
    /** What the section does to the divs. It is the same if only the position has changed. */
    key: string;
}

interface DivDocument {
    lines: readonly string[];
    /** The divs by the lines of their fences. */
    fences: ReadonlyMap<number, DocumentDiv>;
}

/** A div which is not closed yet, and those around it. */
interface OpenDiv {
    content: HTMLElement;
    parent: OpenDiv | null;
    /** The section which shows the outermost div. */
    host: HTMLElement;
}

/** What a section added to the divs. */
interface AddedSection {
    section: DivSection;
    /** The innermost div which is open after the section. */
    openDiv: OpenDiv | null;
    /** The divs which start in the section. */
    blocks: readonly HTMLElement[];
    /** What the section added to divs of sections before it, if that has several parts. */
    addedNodes: readonly Node[];
    /** Put back what the section had, if that was taken apart. */
    restore: (() => void) | null;
    /** The section which shows the line elements, whose lines count from its start there. */
    lineHost: HTMLElement | null;
    lineElements: readonly HTMLElement[];
    lineOffset: number;
}

type SectionCheck = (element: HTMLElement) => boolean;

/** What can be split where a fence is. */
const SPLIT_ELEMENTS = 'p, li, ul, ol, blockquote';
const CONTENT_SELECTOR = '.pem-fenced-div-content';

/**
 * Shows a fenced div in the section where it starts, or several divs if they share sections.
 * Each section adds its content to the divs which are open after the one before it. If one of
 * them changes, only that one and those after it have to be added again.
 */
export class ShownDiv {
    private readonly added: AddedSection[] = [];

    get firstSection(): HTMLElement | undefined {
        return this.added[0]?.section.element;
    }

    /** Count the sections at the start which do not have to be added again. */
    countCurrentSections(sections: readonly DivSection[], isRenderedAgain: SectionCheck): number {
        const end = this.added.findIndex(({ section: { element, key }, openDiv, restore }, index) =>
            sections[index]?.element !== element || sections[index].key !== key ||
            isRenderedAgain(element) ||
            // Another feature has put something else into the section.
            (openDiv !== null && !restore && element.hasChildNodes()));
        return end < 0 ? this.added.length : end;
    }

    /** Give the sections from an index on their content back, and return them. */
    removeSections(startIndex: number, isRenderedAgain: SectionCheck): HTMLElement[] {
        const removed = this.added.splice(startIndex);
        for (const { section: { element }, restore, lineElements, lineOffset } of removed) {
            shiftLines(lineElements, -lineOffset);
            if (!restore) {
                returnSectionContent(element);
            } else if (!isRenderedAgain(element)) {
                restore();
            }
        }
        // What is still in a div of the sections before them was only made for it.
        removed.flatMap(({ addedNodes }) => addedNodes.map(getCurrentNode))
            .filter(node => node.parentElement?.matches(CONTENT_SELECTOR))
            .forEach(node => node.parentNode?.removeChild(node));
        return removed.map(({ section }) => section.element);
    }

    /** Add the sections after those which the divs have, and return them. */
    addSections(sections: readonly DivSection[], document: DivDocument): HTMLElement[] {
        return sections.slice(this.added.length).map(section => {
            const openDiv = this.added[this.added.length - 1]?.openDiv ?? null;
            this.added.push(section.fenceLines.length > 0
                ? new SectionSplit(section, document, openDiv).addAll()
                : addWholeSection(section, openDiv));
            return section.element;
        });
    }

    /** Follow edits which only moved the sections, or changed the numbers of divs. */
    updatePositions(sections: readonly DivSection[], { fences }: DivDocument): void {
        const startLines = new Map(sections.map(({ element, startLine }) => [element, startLine]));
        this.added.forEach((added, index) => {
            const { blocks, lineElements, lineHost, lineOffset } = added;
            const section = sections[index];
            added.section = section;
            if (lineHost) {
                added.lineOffset = section.startLine - (startLines.get(lineHost) ?? section.startLine);
                shiftLines(lineElements, added.lineOffset - lineOffset);
            }
            section.fenceLines.map(line => ({ line, div: fences.get(line) }))
                .filter(({ line, div }) => div?.startLine === line)
                .forEach(({ div }, blockIndex) =>
                    updateTitle(blocks[blockIndex], (div as DocumentDiv).reference));
        });
    }
}

function addWholeSection(section: DivSection, openDiv: OpenDiv | null): AddedSection {
    const { element } = section;
    const lineElements = openDiv ? getLineElements(Array.from(element.childNodes)) : [];
    if (openDiv) {
        moveSectionContent(element, openDiv.content);
    }
    return {
        section,
        openDiv,
        blocks: [],
        addedNodes: [],
        restore: null,
        lineHost: openDiv?.host ?? null,
        lineElements,
        lineOffset: 0
    };
}

/** Shows the parts of a section with fences in the divs which are open there. */
class SectionSplit implements DivTarget {
    private openDiv: OpenDiv | null;
    private readonly blocks: HTMLElement[] = [];
    private readonly addedNodes: Node[] = [];
    private readonly movedNodes: Node[] = [];
    /** The divs of sections before this one. */
    private readonly earlierDivs = new Set<OpenDiv>();
    private readonly markedDivs = new Set<OpenDiv>();

    constructor(
        private readonly section: DivSection,
        private readonly document: DivDocument,
        openDiv: OpenDiv | null
    ) {
        this.openDiv = openDiv;
        for (let div = openDiv; div; div = div.parent) {
            this.earlierDivs.add(div);
        }
    }

    add(node: Node): void {
        const { openDiv, section } = this;
        if (!openDiv) {
            section.element.appendChild(node);
            return;
        }
        if (this.earlierDivs.has(openDiv)) {
            if (!this.markedDivs.has(openDiv)) {
                this.markedDivs.add(openDiv);
                this.addedNodes.push(markSection(section.element, openDiv.content));
            }
            this.addedNodes.push(node);
        }
        if (openDiv.host !== section.element) {
            this.movedNodes.push(node);
        }
        openDiv.content.appendChild(node);
    }

    applyFence(line: number): void {
        const div = this.document.fences.get(line);
        if (div?.startLine !== line) {
            this.openDiv = this.openDiv?.parent ?? null;
            return;
        }
        const { block, content } = createFencedDivElement(div);
        this.add(block);
        this.blocks.push(block);
        this.openDiv = {
            content,
            parent: this.openDiv,
            host: this.openDiv?.host ?? this.section.element
        };
    }

    addAll(): AddedSection {
        const { element, endLine, fenceLines, startLine } = this.section;
        const lineHost = this.openDiv?.host ?? null;
        const restore = keepContent(element);
        const content = Array.from(element.childNodes);
        element.replaceChildren();
        new SectionSplitter(this, new SectionLines(this.document.lines, startLine, endLine), fenceLines)
            .split(content, startLine);
        return {
            section: this.section,
            openDiv: this.openDiv,
            blocks: this.blocks,
            addedNodes: this.addedNodes,
            restore,
            lineHost,
            lineElements: getLineElements(this.movedNodes),
            lineOffset: 0
        };
    }
}

/** Show the current title of a div, whose number can change with other divs. */
function updateTitle(block: HTMLElement, { blockTitleText }: FencedDivReference): void {
    const title = block.querySelector<HTMLElement>(`:scope > .${CSS_CLASSES.FENCED_DIV_TITLE}`);
    if (title && title.textContent !== blockTitleText) {
        title.textContent = blockTitleText;
    }
}

/** Remember the structure of what a section has, and return a function which restores it. */
function keepContent(section: HTMLElement): () => void {
    const kept = [
        section,
        ...Array.from(section.querySelectorAll<HTMLElement>(SPLIT_ELEMENTS))
            .filter(element => !isInEmbed(element, section))
    ].map(element => ({
        element,
        nodes: Array.from(element.childNodes),
        start: element.getAttribute('start')
    }));
    return () => kept.forEach(({ element, nodes, start }) => {
        element.replaceChildren(...nodes.map(getCurrentNode));
        if (start !== null) {
            element.setAttribute('start', start);
        } else if (element.hasAttribute('start')) {
            element.removeAttribute('start');
        }
    });
}
