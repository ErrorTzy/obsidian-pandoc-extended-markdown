import { ReadingModeRenderer, RenderContext } from '../extended-lists/lineRenderer';
import { ReadingModeContext } from '../../pipeline/types';
import type { PreviewSections } from '../../utils/previewSections';
import { DefinitionNotes } from './definitionNotes';
import {
    type DefinitionDomSignature,
    getDefinitionDomSignature
} from './definitionSignature';
import { renderDefinitionBlockWithHost } from './hostRenderer';
import type { PandocDefinitionListBlock } from '../../../shared/utils/definitionListParser';
import { renderPandocDefinitionListBlock } from './sourceRenderer';

/** The definition lists which blocks of a note are rendered as. */
export interface DefinitionBlockLists {
    /** Get what the list of a block looks like. */
    getSignature(block: PandocDefinitionListBlock): DefinitionDomSignature;
    /** Get a list for the document, or null if it still has to be rendered. */
    takeList(block: PandocDefinitionListBlock): HTMLElement | null;
}

/** Lists which this plugin renders on its own, for notes without Obsidian's renderer. */
export class SourceDefinitionLists implements DefinitionBlockLists {
    private readonly renderer = new ReadingModeRenderer();
    private readonly lists = new Map<PandocDefinitionListBlock, HTMLElement>();

    constructor(private readonly renderContext: RenderContext) {}

    getSignature(block: PandocDefinitionListBlock): DefinitionDomSignature {
        const list = this.lists.get(block) ?? this.render(block);
        this.lists.set(block, list);
        return getDefinitionDomSignature([list], block);
    }

    takeList(block: PandocDefinitionListBlock): HTMLElement {
        const list = this.lists.get(block) ?? this.render(block);
        this.lists.delete(block);
        return list;
    }

    private render(block: PandocDefinitionListBlock): HTMLElement {
        return renderPandocDefinitionListBlock(
            block,
            this.renderContext,
            (target, content) => this.renderer.appendContent(target, content)
        );
    }
}

/** Signatures outlive the lists, as most lists are in the document already when they are needed. */
const signatures = new WeakMap<PandocDefinitionListBlock, DefinitionDomSignature>();

/**
 * Lists whose content Obsidian renders. This takes long, but the document changes often, for
 * example whenever a note is scrolled. A list is therefore only rendered to get its signature
 * for the first time, and to insert it.
 */
export class HostDefinitionLists implements DefinitionBlockLists {
    private readonly lists = new Map<PandocDefinitionListBlock, HTMLElement>();
    private readonly rendered = new Set<PandocDefinitionListBlock>();
    private missing = new Set<PandocDefinitionListBlock>();

    constructor(
        private readonly context: ReadingModeContext,
        private readonly root: HTMLElement,
        private readonly preview: PreviewSections | null
    ) {}

    static hasSignature(block: PandocDefinitionListBlock): boolean {
        return signatures.has(block);
    }

    getSignature(block: PandocDefinitionListBlock): DefinitionDomSignature {
        return signatures.get(block) ?? getDefinitionDomSignature([], block);
    }

    takeList(block: PandocDefinitionListBlock): HTMLElement | null {
        const list = this.lists.get(block) ?? null;
        this.lists.delete(block);
        // A block only gets one list, so that the document cannot ask for more forever.
        if (!list && !this.rendered.has(block)) {
            this.missing.add(block);
        }
        return list;
    }

    /** Get the blocks whose lists were asked for before they were rendered. */
    takeMissing(): PandocDefinitionListBlock[] {
        const missing = Array.from(this.missing);
        this.missing = new Set();
        return missing;
    }

    /** Render the lists of some blocks. Returns whether Obsidian could render all of them. */
    async render(blocks: readonly PandocDefinitionListBlock[]): Promise<boolean> {
        const lists = await Promise.all(blocks.map(block =>
            renderDefinitionBlockWithHost(
                block,
                this.context,
                DefinitionNotes.find(block, this.context, this.root, this.preview)
            )));
        lists.forEach((list, index) => {
            const block = blocks[index];
            this.rendered.add(block);
            if (list) {
                this.lists.set(block, list);
                signatures.set(block, getDefinitionDomSignature([list], block));
            }
        });
        return lists.every(list => list !== null);
    }
}
