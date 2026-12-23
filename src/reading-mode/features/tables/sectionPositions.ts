import type { App } from 'obsidian';

import type {
    ExtendedMarkdownView,
    ExtendedPreviewRenderer,
    SectionInfo
} from '../../../shared/types/obsidian-extended';

/** Find the renderer of an open note by the element which holds its sections. */
export function findPreviewRenderer(
    app: App | undefined,
    container: HTMLElement
): ExtendedPreviewRenderer | null {
    return app?.workspace.getLeavesOfType('markdown')
        .map(({ view }) => (view as ExtendedMarkdownView).previewMode?.renderer)
        .find(renderer => renderer?.sizerEl === container) ?? null;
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
