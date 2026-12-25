import type { App, MarkdownPostProcessorContext } from 'obsidian';

import type {
    ExtendedComponent,
    ExtendedMarkdownView,
    ExtendedPreviewRenderer,
    SectionInfo
} from '../../shared/types/obsidian-extended';

import { findSourceSection, getContentTarget } from './sectionContent';

/** Renderers of embedded notes, which take longer to find. Each one keeps its element. */
const embedRenderers = new WeakMap<HTMLElement, ExtendedPreviewRenderer>();

/** Find the renderer of an open or embedded note by the element which holds its sections. */
export function findPreviewRenderer(
    app: App | undefined,
    container: HTMLElement
): ExtendedPreviewRenderer | null {
    if (!container.classList.contains('markdown-preview-section')) {
        return null;
    }
    const views = getPreviewViews(app);
    const found = embedRenderers.get(container) ?? views
        .map(({ previewMode }) => previewMode?.renderer)
        .find(renderer => renderer?.sizerEl === container);
    if (found) {
        return found;
    }
    const embedRenderer = findEmbedRenderer(views, container);
    if (embedRenderer) {
        embedRenderers.set(container, embedRenderer);
    }
    return embedRenderer;
}

/** Get the views which can show notes: those of notes, and canvases with notes in their cards. */
export function getPreviewViews(app: App | undefined): (ExtendedMarkdownView & ExtendedComponent)[] {
    return ['markdown', 'canvas'].flatMap(type => app?.workspace?.getLeavesOfType?.(type) ?? [])
        .map(({ view }) => view as ExtendedMarkdownView & ExtendedComponent);
}

/** Go through all components of some views, which include embeds in embeds and in popovers. */
function findEmbedRenderer(
    views: ExtendedComponent[],
    container: HTMLElement
): ExtendedPreviewRenderer | null {
    const components = new Set(views);
    // A set also goes through what is added to it on the way.
    for (const component of components) {
        const renderer = component.renderer ?? component.previewMode?.renderer;
        if (renderer?.sizerEl === container) {
            return renderer;
        }
        component._children?.forEach(child => components.add(child));
        component.canvas?.nodes?.forEach(({ child }) => child && components.add(child));
        if (component.hoverPopover) {
            components.add(component.hoverPopover);
        }
    }
    return null;
}

/**
 * Read the positions of all sections at once. `getSectionInfo` returns the same, but
 * goes through all sections for each element, which takes too long in long notes.
 * Returns null if the renderer does not have the expected properties.
 */
export function readSectionPositions(
    renderer: ExtendedPreviewRenderer | null
): ReadonlyMap<HTMLElement, SectionInfo> | null {
    const { sections, lastText } = renderer ?? {};
    if (!Array.isArray(sections) || lastText === undefined ||
        !sections.every(({ el, start, end }) => el && start && end)) {
        return null;
    }
    const text = lastText ?? '';
    return new Map(sections.map(({ el, start, end }) =>
        [el, { text, lineStart: start.line, lineEnd: end.line }]));
}

/** Read the positions of the sections which are in the document, with what all plugins can use. */
function readShownPositions(
    container: HTMLElement,
    context: MarkdownPostProcessorContext
): ReadonlyMap<HTMLElement, SectionInfo> | null {
    const positions = new Map(Array.from(container.children).flatMap(child => {
        const element = child as HTMLElement;
        const position = context.getSectionInfo?.(element);
        return position ? [[element, position] as const] : [];
    }));
    return positions.size > 0 ? positions : null;
}

/** Whether an element is before another one, if both are in the same document. */
export function isBeforeInDocument(element: Element, other: Element): boolean {
    const position = other.compareDocumentPosition(element);
    return (position & Node.DOCUMENT_POSITION_PRECEDING) !== 0 &&
        (position & Node.DOCUMENT_POSITION_DISCONNECTED) === 0;
}

export interface FoundSections {
    /** Elements of all sections, whether they are in the document or not. */
    sections: HTMLElement[];
    /** Elements of the sections whose content is in the document. */
    elements: HTMLElement[];
}

/**
 * The sections of an open note, of which Obsidian only keeps the visible ones in the document.
 * A fenced div shows the content of its sections in the one where it starts.
 */
export class PreviewSections {
    private sectionsByLine: Map<number, HTMLElement[]> | null = null;
    private missingSections: Set<HTMLElement> | null = null;
    private sectionElements: HTMLElement[] | null = null;
    private indices: ReadonlyMap<HTMLElement, number> | null = null;
    private readonly changedSections = new Set<HTMLElement>();

    private constructor(
        readonly container: HTMLElement,
        private readonly renderer: ExtendedPreviewRenderer | null,
        private readonly positions: ReadonlyMap<HTMLElement, SectionInfo>,
        /** The text which the sections were made of, or an empty one until they are made. */
        readonly text: string
    ) {}

    /**
     * Returns null if the element does not hold the sections of an open note. The renderer cannot be
     * found if another plugin shows the note. The context then tells about the sections in the document.
     */
    static read(
        app: unknown,
        container: HTMLElement,
        postProcessorContext?: MarkdownPostProcessorContext
    ): PreviewSections | null {
        const renderer = findPreviewRenderer(app as App | undefined, container);
        const positions = readSectionPositions(renderer);
        if (positions) {
            return new PreviewSections(container, renderer, positions, renderer?.lastText ?? '');
        }
        const shownPositions = postProcessorContext
            ? readShownPositions(container, postProcessorContext)
            : null;
        const [first] = shownPositions?.values() ?? [];
        return shownPositions && new PreviewSections(container, null, shownPositions, first.text);
    }

    find(startLine: number, endLine: number): FoundSections {
        this.sectionsByLine ??= this.groupByLine();
        const found = new Set<HTMLElement>();
        for (let line = startLine; line <= endLine; line++) {
            this.sectionsByLine.get(line)?.forEach(section => found.add(section));
        }
        const sections = Array.from(found);
        return { sections, elements: sections.filter(section => this.isShown(section)) };
    }

    /** Whether a section has no other lines than the given ones. */
    isWithin(section: HTMLElement, startLine: number, endLine: number): boolean {
        const position = this.positions.get(section);
        return position !== undefined &&
            position.lineStart >= startLine && position.lineEnd <= endLine;
    }

    /**
     * Get the lines of the section which an element comes from. Returns null if they are not known,
     * as for footnotes, whose section has the position of the last line.
     */
    getSourcePosition(element: HTMLElement): SectionInfo | null {
        const section = this.getSection(element);
        return section && !section.matches('.el-section') ? this.getPosition(section) : null;
    }

    /** The elements of the sections whose content is in the document. */
    get shownSections(): HTMLElement[] {
        return this.sections.filter(section => this.isShown(section));
    }

    /** The elements of all sections. */
    get sections(): readonly HTMLElement[] {
        this.sectionElements ??= Array.from(this.positions.keys());
        return this.sectionElements;
    }

    /** Get the lines of a section, or null if the note does not have it anymore. */
    getPosition(section: HTMLElement): SectionInfo | null {
        return this.positions.get(section) ?? null;
    }

    /** Whether Obsidian has made the content of a section, which takes a while in long notes. */
    isRendered(section: HTMLElement): boolean {
        this.missingSections ??= new Set(this.renderer?.sections
            ?.filter(({ rendered }) => rendered === false).map(({ el }) => el));
        return !this.missingSections.has(section);
    }

    /** Get the section which an element comes from, even if another section shows it. */
    getSection(element: HTMLElement): HTMLElement | null {
        return findSourceSection(element, candidate => this.positions.has(candidate));
    }

    /** Get the section which has an element in the document, even if it comes from another one. */
    getShownSection(element: HTMLElement): HTMLElement | null {
        let section: HTMLElement | null = element;
        while (section && !this.positions.has(section)) {
            section = section.parentElement;
        }
        return section;
    }

    /** Get the element before another one, which can be in the section before. */
    getPrevious(element: HTMLElement): HTMLElement | null {
        return this.getNeighbour(element, 'previousElementSibling', 'lastElementChild', -1);
    }

    /** Get the element after another one, which can be in the next section. */
    getNext(element: HTMLElement): HTMLElement | null {
        return this.getNeighbour(element, 'nextElementSibling', 'firstElementChild', 1);
    }

    private getNeighbour(
        element: HTMLElement,
        sibling: 'previousElementSibling' | 'nextElementSibling',
        child: 'firstElementChild' | 'lastElementChild',
        step: number
    ): HTMLElement | null {
        const section = element.parentElement;
        if (element[sibling] || !section || !this.positions.has(section)) {
            return element[sibling] as HTMLElement | null;
        }
        const { sections } = this;
        this.indices ??= new Map(sections.map((current, index) => [current, index]));
        for (let index = (this.indices.get(section) ?? 0) + step; sections[index]; index += step) {
            const neighbour = sections[index];
            if (!this.isRendered(neighbour) || neighbour.classList.contains('mod-ui')) {
                return null;
            }
            // The content of a section without elements is shown by another one.
            if (neighbour[child]) {
                return neighbour[child] as HTMLElement;
            }
        }
        return null;
    }

    /** Let Obsidian render sections again, which show something else than their source by now. */
    renderAgain(sections: readonly HTMLElement[]): void {
        if (sections.length === 0) {
            return;
        }
        const outdated = new Set(sections);
        this.missingSections = null;
        this.renderer?.sections?.filter(({ el }) => outdated.has(el)).forEach(section => {
            section.rendered = false;
            section.el.replaceChildren();
        });
        this.renderer?.queueRender?.();
    }

    /** Remember that a section got other content than Obsidian rendered. */
    markChanged(section: HTMLElement): void {
        this.changedSections.add(section);
        this.changedSections.add(this.getHost(section));
    }

    /**
     * Let Obsidian measure the changed sections again. It decides by their heights which ones
     * it shows, how long the note is, and in an embed also how much of the note is visible.
     */
    measureChanged(): void {
        if (this.changedSections.size === 0) {
            return;
        }
        this.renderer?.sections?.filter(({ el }) => this.changedSections.has(el))
            .forEach(section => section.resetCompute?.());
        this.changedSections.clear();
        this.renderer?.queueRender?.();
    }

    /** Get the section which shows the content of another one, or the start of it. */
    getHost(section: HTMLElement): HTMLElement {
        const target = getContentTarget(section);
        return (target && this.getShownSection(target)) ?? section;
    }

    private isShown(section: HTMLElement): boolean {
        return this.getHost(section).parentElement === this.container;
    }

    private groupByLine(): Map<number, HTMLElement[]> {
        const sectionsByLine = new Map<number, HTMLElement[]>();
        this.positions.forEach(({ lineStart, lineEnd }, element) => {
            // The title, properties, and footer of a note have the position of its start.
            if (element.classList.contains('mod-ui')) {
                return;
            }
            for (let line = lineStart; line <= lineEnd; line++) {
                const sections = sectionsByLine.get(line);
                if (sections) {
                    sections.push(element);
                } else {
                    sectionsByLine.set(line, [element]);
                }
            }
        });
        return sectionsByLine;
    }
}
