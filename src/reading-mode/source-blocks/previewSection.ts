import { MarkdownRenderChild } from 'obsidian';

import type { ReadingModeContext } from '../pipeline/context';
import type { SourceRange } from './sourceBlocks';

import { getSectionContent, isMoved, replaceSectionContent } from '../utils/sectionContent';

/** What Obsidian made of a section whose lines belong to a block of the plugin. */
export interface SectionClaim {
    nodes: Node[];
    layoutClass: string | null;
    lifetime: MarkdownRenderChild;
}

/** What a section shows in place of the lines of a region. */
export interface RenderedRegion {
    key: string;
    startLine: number;
    /** Set if the region is a single block, which a fenced div may have moved. */
    block: HTMLElement | null;
    component: MarkdownRenderChild;
}

const LAYOUT_CLASS = /^el-/;
/** Obsidian's class for the section of a table, whose spacing in themes fits all blocks. */
const TABLE_LAYOUT_CLASS = 'el-table';

class SectionLifetime extends MarkdownRenderChild {
    constructor(element: HTMLElement, private readonly onRemoved: () => void) {
        super(element);
    }

    onunload(): void {
        this.onRemoved();
    }
}

/** A block of the document which Obsidian rendered into an element of its own. */
export class PreviewSection implements SourceRange {
    readonly element: HTMLElement;
    lineStart: number;
    lineEnd: number;
    /** Obsidian appends all footnotes to the last line, whatever it contains. */
    readonly isFootnotes: boolean;
    isProcessed = false;
    /** Whether Obsidian has rendered the section since its region was last rendered. */
    isFresh = true;
    rendered: RenderedRegion | null = null;
    private currentClaim: SectionClaim | null = null;

    constructor(
        readonly context: ReadingModeContext,
        { lineStart, lineEnd }: SourceRange,
        /** Called when Obsidian removes the section while a region has claimed it. */
        private readonly onRemoved: (section: PreviewSection) => void
    ) {
        this.element = context.element;
        this.lineStart = lineStart;
        this.lineEnd = lineEnd;
        this.isFootnotes = this.element.querySelector(':scope > section.footnotes') !== null;
    }

    get isClaimed(): boolean {
        return this.currentClaim !== null;
    }

    /** The nodes which Obsidian rendered, if a region has taken their place. */
    get originalNodes(): readonly Node[] {
        return this.currentClaim?.nodes ?? [];
    }

    /** What the section shows, if a fenced div has moved it out of the section. */
    get movedRegion(): RenderedRegion | null {
        return this.rendered?.block && !this.element.contains(this.rendered.block) && !isMoved(this.element)
            ? this.rendered
            : null;
    }

    /** Take the place of what Obsidian made of the section, which is kept for later. */
    claim(): SectionClaim {
        if (!this.currentClaim) {
            this.currentClaim = {
                nodes: getSectionContent(this.element),
                layoutClass: Array.from(this.element.classList)
                    .find(name => LAYOUT_CLASS.test(name)) ?? null,
                lifetime: new SectionLifetime(this.element, () => {
                    if (this.currentClaim) {
                        this.onRemoved(this);
                    }
                })
            };
            this.context.postProcessorContext.addChild(this.currentClaim.lifetime);
            replaceSectionContent(this.element, []);
        }
        this.setLayoutClass(TABLE_LAYOUT_CLASS);
        return this.currentClaim;
    }

    /** Remove what was rendered for a region, but keep the claim. */
    clear(): void {
        if (this.rendered) {
            replaceSectionContent(this.element, []);
            this.currentClaim?.lifetime.removeChild(this.rendered.component);
            this.rendered = null;
        }
    }

    /** Show the section as Obsidian rendered it. */
    restore(): void {
        if (this.currentClaim) {
            replaceSectionContent(this.element, this.currentClaim.nodes);
            this.setLayoutClass(this.currentClaim.layoutClass);
            this.endClaim();
        }
    }

    /** Leave the element to Obsidian, which has removed it or filled it again. */
    abandon(): void {
        if (this.currentClaim) {
            if (this.currentClaim.layoutClass !== TABLE_LAYOUT_CLASS) {
                this.element.classList.remove(TABLE_LAYOUT_CLASS);
            }
            this.endClaim();
        }
    }

    setLayoutClass(layoutClass: string | null): void {
        const { classList } = this.element;
        classList.remove(...Array.from(classList)
            .filter(name => LAYOUT_CLASS.test(name) && name !== layoutClass));
        if (layoutClass) {
            classList.add(layoutClass);
        }
    }

    private endClaim(): void {
        const lifetime = this.currentClaim?.lifetime;
        this.currentClaim = null;
        lifetime?.unload();
    }
}
