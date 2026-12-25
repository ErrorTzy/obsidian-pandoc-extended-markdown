import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { ReadingModeContext } from '../../pipeline/types';

import { createDocumentLines, createFragmentLines } from '../../../shared/tables/documentTables';
import { refreshPreviews } from '../../utils/previewRefresh';
import { PreviewSections } from '../../utils/previewSections';
import {
    applyMarkersOfLines,
    applyMarkersOfSource,
    applyUnorderedListMarkerClasses,
    clearUnorderedListMarkerClasses
} from './markerClasses';

const previews = new WeakMap<HTMLElement, MarkerPreview>();

/** Style the list items of an element, and remember its preview for edits. */
export function processListMarkers(context: ReadingModeContext): void {
    const { config, element, postProcessorContext, sectionInfo, shownSource } = context;
    const { containerEl } = postProcessorContext as ExtendedPostProcessorContext;
    if (!config.enableUnorderedListMarkerStyles) {
        clearUnorderedListMarkerClasses(element);
        if (containerEl) {
            previews.delete(containerEl);
        }
        return;
    }
    if (!sectionInfo && shownSource !== undefined) {
        applyMarkersOfSource(element, createDocumentLines(shownSource.split('\n')), config);
        return;
    }
    applyUnorderedListMarkerClasses(element, postProcessorContext, config);
    if (containerEl && sectionInfo && !previews.has(containerEl)) {
        previews.set(containerEl, new MarkerPreview(containerEl, context, sectionInfo.text));
    }
}

/** Style the list items of Markdown which this plugin has rendered on its own. */
export function processFragmentMarkers(
    element: HTMLElement,
    source: string,
    config: ProcessorConfig
): void {
    if (config.enableUnorderedListMarkerStyles) {
        applyMarkersOfSource(element, createFragmentLines(source.split('\n')), config);
    }
}

/** Update lists after edits of their markers, for which Obsidian renders nothing. */
export function refreshListMarkerPreviews(app: App, changedFile?: TFile): void {
    refreshPreviews(app, previews, changedFile);
}

class MarkerPreview {
    constructor(
        private readonly container: HTMLElement,
        private readonly context: ReadingModeContext,
        /** The text whose markers all sections show. */
        private shownText: string
    ) {}

    get sourcePath(): string {
        return this.context.sourcePath;
    }

    refresh(): void {
        const preview = PreviewSections.read(this.context.app, this.container);
        if (!preview || preview.text === this.shownText) {
            return;
        }
        const { text } = preview;
        this.shownText = text;
        preview.sections.forEach(section => {
            const position = preview.getPosition(section);
            if (position) {
                applyMarkersOfLines(section, { text, lineStart: position.lineStart });
            }
        });
    }
}
