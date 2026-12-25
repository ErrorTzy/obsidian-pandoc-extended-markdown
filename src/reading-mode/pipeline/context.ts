import type { App, MarkdownPostProcessorContext } from 'obsidian';

import type { DocumentState } from '../../core/state/pluginStateManager';
import type { FencedDivReference } from '../../shared/types/fencedDivTypes';
import type { ExtendedPostProcessorContext, SectionInfo } from '../../shared/types/obsidian-extended';
import type { ProcessorConfig } from '../../shared/types/processorConfig';
import type { DocumentLabels } from '../../shared/document/documentLabels';
import type { ExampleNumbering } from '../features/example-lists/exampleNumbering';

import { pluginStateManager } from '../../core/state/pluginStateManager';

import { findFragmentExamples } from '../../shared/rendering/fragmentExamples';
import { updateFencedDivLabels } from '../../shared/document/documentDivs';
import { readDocumentLabels } from '../features/custom-labels/documentLabels';
import { readShownLabels } from '../features/custom-labels/labelItems';
import { RenderedNumbering, SourceNumbering, readDocumentExamples } from '../features/example-lists/exampleNumbering';
import { readSourceDivs } from '../features/fenced-divs/sourceDivs';

/** An element which Obsidian or this plugin has rendered, with what is known about its source. */
export interface ReadingModeContext {
    app: App;
    config: ProcessorConfig;
    element: HTMLElement;
    postProcessorContext: MarkdownPostProcessorContext;
    sourcePath: string;
    /** Holds all sections of the preview, which only Obsidian itself tells. */
    container: HTMLElement | null;
    /**
     * The lines of the element in its note, as long as it is a section of a preview. The text is the
     * one which Obsidian rendered. The file can still be older.
     */
    sectionInfo: SectionInfo | null;
    /** The source of an element which shows a note, or a part of it, at once and has no sections. */
    shownSource?: string;
    /** The numbers of the note, or else those which can be told from the element. */
    examples: ExampleNumbering;
    labels: DocumentLabels;
    /** What the ids of fenced divs refer to. */
    divLabels: ReadonlyMap<string, FencedDivReference>;
    /** What all elements of the note have in common. */
    documentState: DocumentState;
}

export function createReadingModeContext(
    app: App,
    element: HTMLElement,
    postProcessorContext: MarkdownPostProcessorContext,
    config: ProcessorConfig,
    sectionInfo = findSectionInfo(element, postProcessorContext)
): ReadingModeContext {
    const sourcePath = postProcessorContext.sourcePath || 'unknown';
    const documentState = pluginStateManager.getDocumentState(sourcePath);
    if (sectionInfo?.text) {
        rememberDocument(documentState, sectionInfo.text, config);
    }
    return {
        app,
        config,
        element,
        postProcessorContext,
        sourcePath,
        container: (postProcessorContext as ExtendedPostProcessorContext).containerEl ?? null,
        sectionInfo,
        examples: createNumbering(element, sourcePath, documentState),
        labels: documentState.labels ?? readShownLabels(element),
        divLabels: documentState.fencedDivLabels,
        documentState
    };
}

function findSectionInfo(element: HTMLElement, context: MarkdownPostProcessorContext): SectionInfo | null {
    const section = element.closest<HTMLElement>('.markdown-preview-section');
    return context.getSectionInfo(element) ?? (section && context.getSectionInfo(section));
}

/** Keep the numbers of a note for its elements without a source, such as the cells of tables. */
function rememberDocument(documentState: DocumentState, text: string, config: ProcessorConfig): void {
    updateFencedDivLabels(documentState.fencedDivLabels, readSourceDivs(text, config));
    documentState.examples = readDocumentExamples(text, config);
    documentState.labels = readDocumentLabels(text, config);
}

function createNumbering(
    element: HTMLElement,
    sourcePath: string,
    { examples }: DocumentState
): ExampleNumbering {
    // The cells of a table in the editor are not in the source as they are rendered.
    const fragment = findFragmentExamples(element);
    if (fragment) {
        return new SourceNumbering(fragment);
    }
    return examples ? SourceNumbering.ofDocument(examples) : new RenderedNumbering(sourcePath);
}
