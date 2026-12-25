/**
 * Extended type definitions for Obsidian's internal APIs.
 * These are not officially documented but are used for compatibility.
 */
import type { TFile, View } from 'obsidian';

/**
 * The part of a note which an element shows. The lines are inclusive.
 */
export interface SectionInfo {
    text: string;
    lineStart: number;
    lineEnd: number;
}

/**
 * Extended type for the context of a Markdown postprocessor.
 */
export interface ExtendedPostProcessorContext {
    /** Element which holds all sections of a preview, even while a section is detached. */
    containerEl?: HTMLElement;
}

/**
 * Extended type for the renderer of a reading view, which splits a note into sections.
 */
export interface ExtendedPreviewRenderer {
    /** Runs a callback once the current text is rendered, or at once if it is. */
    onRendered?: (callback: () => void) => void;
    /** Element which holds all sections. */
    sizerEl?: HTMLElement;
    /** The text which the sections were made of. */
    lastText?: string | null;
    sections?: ExtendedPreviewSection[];
    /** Renders and measures what is missing, and then shows the sections near the visible part. */
    queueRender?: () => void;
    /** Element which scrolls. */
    previewEl?: HTMLElement;
    /** Scrolls to a line, with its fraction. Returns false if some sections are not measured yet. */
    applyScroll?: (line: number, options?: PreviewScrollOptions) => boolean;
    /** Gets the line at the top of the visible part, or null if that is not known yet. */
    getScroll?: () => number | null;
    /** Marks an element for a moment. */
    highlightEl?: (element: HTMLElement) => void;
}

export interface PreviewScrollOptions {
    center?: boolean;
    highlight?: boolean;
}

/**
 * Extended type for a part of a note in the reading view, such as a paragraph.
 */
export interface ExtendedPreviewSection {
    el: HTMLElement;
    start: { line: number };
    end: { line: number };
    /** Whether Obsidian has made the content of the section, which it does step by step. */
    rendered?: boolean;
    /** Forgets the height of the section, which is measured when it is shown the next time. */
    resetCompute?: () => void;
}

/**
 * Extended type for the reading view of a note.
 */
export interface ExtendedPreviewMode {
    containerEl?: HTMLElement;
    renderer?: ExtendedPreviewRenderer;
}

/**
 * Extended type for a component, of which each one can have others, such as embedded notes.
 */
export interface ExtendedComponent {
    _children?: ExtendedComponent[];
    /** The popover of a link in what the component shows. */
    hoverPopover?: ExtendedComponent | null;
    renderer?: ExtendedPreviewRenderer;
    /** The preview in a card of a canvas. */
    previewMode?: ExtendedPreviewMode;
    /** The cards of a canvas, which are not children of its view. */
    canvas?: { nodes?: ReadonlyMap<string, { child?: ExtendedComponent }> };
}

/**
 * Extended type for the view of a note. The view of a tab which was not opened yet
 * has none of these properties.
 */
export interface ExtendedMarkdownView extends View {
    file?: TFile | null;
    previewMode?: ExtendedPreviewMode;
}
