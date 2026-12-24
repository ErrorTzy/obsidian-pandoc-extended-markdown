import type { App } from 'obsidian';

import type {
    ExtendedComponent,
    ExtendedMarkdownView,
    ExtendedPreviewRenderer,
    SectionInfo
} from '../../shared/types/obsidian-extended';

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
    const views = app?.workspace?.getLeavesOfType?.('markdown')
        .map(({ view }) => view as ExtendedMarkdownView) ?? [];
    const found = embedRenderers.get(container) ?? views
        .map(({ previewMode }) => previewMode?.renderer)
        .find(renderer => renderer?.sizerEl === container);
    if (found) {
        return found;
    }
    const embedRenderer = findEmbedRenderer(views as unknown[] as ExtendedComponent[], container);
    if (embedRenderer) {
        embedRenderers.set(container, embedRenderer);
    }
    return embedRenderer;
}

/** Go through all components of some views, which include embeds in embeds and in popovers. */
function findEmbedRenderer(
    views: ExtendedComponent[],
    container: HTMLElement
): ExtendedPreviewRenderer | null {
    const components = new Set(views);
    // A set also goes through what is added to it on the way.
    for (const component of components) {
        if (component.renderer?.sizerEl === container) {
            return component.renderer;
        }
        component._children?.forEach(child => components.add(child));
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

/** Whether an element is before another one, if both are in the same document. */
export function isBeforeInDocument(element: Element, other: Element): boolean {
    const position = other.compareDocumentPosition(element);
    return (position & Node.DOCUMENT_POSITION_PRECEDING) !== 0 &&
        (position & Node.DOCUMENT_POSITION_DISCONNECTED) === 0;
}

export interface FoundSections {
    /** Elements of all sections, whether they are in the document or not. */
    sections: HTMLElement[];
    /** Elements of the sections which are in the document. */
    elements: HTMLElement[];
}

/** The sections of an open note, of which Obsidian only keeps the visible ones in the document. */
export class PreviewSections {
    private sectionsByLine: Map<number, HTMLElement[]> | null = null;
    private readonly changedSections = new Set<HTMLElement>();

    private constructor(
        readonly container: HTMLElement,
        private readonly renderer: ExtendedPreviewRenderer | null,
        private readonly positions: ReadonlyMap<HTMLElement, SectionInfo>,
        /** The text which the sections were made of, or an empty one until they are made. */
        readonly text: string
    ) {}

    /** Returns null if the element does not hold the sections of an open note. */
    static read(app: unknown, container: HTMLElement): PreviewSections | null {
        const renderer = findPreviewRenderer(app as App | undefined, container);
        const positions = readSectionPositions(renderer);
        return positions &&
            new PreviewSections(container, renderer, positions, renderer?.lastText ?? '');
    }

    find(startLine: number, endLine: number): FoundSections {
        this.sectionsByLine ??= this.groupByLine();
        const found = new Set<HTMLElement>();
        for (let line = startLine; line <= endLine; line++) {
            this.sectionsByLine.get(line)?.forEach(section => found.add(section));
        }
        const sections = Array.from(found);
        return {
            sections,
            elements: sections.filter(section => section.parentElement === this.container)
        };
    }

    /** Whether a section has no other lines than the given ones. */
    isWithin(section: HTMLElement, startLine: number, endLine: number): boolean {
        const position = this.positions.get(section);
        return position !== undefined &&
            position.lineStart >= startLine && position.lineEnd <= endLine;
    }

    /** The elements of the sections which are in the document. */
    get shownSections(): HTMLElement[] {
        return (Array.from(this.container.children) as HTMLElement[])
            .filter(element => this.positions.has(element));
    }

    /** Whether an element is shown before another one, even if one is not in the document. */
    isBefore(element: HTMLElement, other: HTMLElement): boolean {
        const [section, otherSection] = [element, other].map(item => this.getSection(item));
        const line = section && this.positions.get(section)?.lineStart;
        const otherLine = otherSection && this.positions.get(otherSection)?.lineStart;
        return typeof line === 'number' && typeof otherLine === 'number' && line !== otherLine
            ? line < otherLine
            : isBeforeInDocument(element, other);
    }

    /** Get the section which an element is in, or is itself. */
    getSection(element: HTMLElement): HTMLElement | null {
        let section: HTMLElement | null = element;
        while (section && !this.positions.has(section)) {
            section = section.parentElement;
        }
        return section;
    }

    /** Remember that a section got other content than Obsidian rendered. */
    markChanged(section: HTMLElement): void {
        this.changedSections.add(section);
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
