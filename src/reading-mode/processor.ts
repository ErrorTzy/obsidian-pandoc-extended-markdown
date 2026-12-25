import type { App, MarkdownPostProcessorContext, TFile } from 'obsidian';

import type { ProcessorConfig } from '../shared/types/processorConfig';

import { findFragmentExamples } from '../shared/rendering/fragmentExamples';
import { getEnabledTextStyles, mayContainStyledAttributes } from '../shared/textStyles/textStyles';
import { readDocumentLabels } from './features/custom-labels/documentLabels';
import { processLabelSection, refreshLabelPreviews } from './features/custom-labels/labelPreviews';
import { SourceNumbering, readDocumentExamples } from './features/example-lists/exampleNumbering';
import { processExampleSection, refreshExamplePreviews } from './features/example-lists/examplePreviews';
import { processDivSection, refreshFencedDivPreviews } from './features/fenced-divs/divPreviews';
import { readSourceDivs } from './features/fenced-divs/sourceDivs';
import { processWithBlocks, refreshBlockPreviews } from './source-blocks/processor';
import { refreshListMarkerPreviews } from './features/unordered-lists/markerPreviews';
import { ReadingModeContext, createReadingModeContext } from './pipeline/context';
import { isShownFromFile, readShownSource } from './pipeline/shownSource';
import { readNote } from './pipeline/sourceText';

/** Process an element which Obsidian has rendered. It waits for the returned promise, if any. */
export function processReadingMode(
    element: HTMLElement,
    postProcessorContext: MarkdownPostProcessorContext,
    config: ProcessorConfig,
    app: App
): Promise<void> | void {
    const context = createReadingModeContext(app, element, postProcessorContext, config);
    processExampleSection(context);
    processLabelSection(context);
    // Also for sections with blocks, which do not go through the steps for an element.
    processDivSection(context);
    return needsSource(context)
        ? addSource(context).then(processWithBlocks)
        : processWithBlocks(context);
}

/**
 * Update open previews, for which Obsidian does not always render something after an edit.
 * Only those of the changed file are updated if one is given.
 */
export function refreshReadingPreviews(app: App, changedFile?: TFile): void {
    [
        refreshBlockPreviews,
        refreshFencedDivPreviews,
        refreshExamplePreviews,
        refreshLabelPreviews,
        // Items in fenced divs have the lines which those give them.
        refreshListMarkerPreviews
    ].forEach(refresh => refresh(app, changedFile));
}

/** Whether an element has syntax which cannot be told from what Obsidian rendered. */
function needsSource(context: ReadingModeContext): boolean {
    const { config, documentState, element, sectionInfo } = context;
    // The editor has told the numbers of its tables.
    if (sectionInfo || findFragmentExamples(element)) {
        return false;
    }
    const text = element.textContent ?? '';
    const hasNumbers = (config.enableExampleLists && text.includes('@')) ||
        (config.enableCustomLabelLists && text.includes('{::')) ||
        (config.enableFencedDivs && /@|:::/.test(text));
    if (!isShownFromFile(context)) {
        // An open note has told its numbers already.
        return hasNumbers && documentState.examples === undefined;
    }
    return hasNumbers ||
        (config.enableUnorderedListMarkerStyles && element.querySelector('ul') !== null) ||
        (getEnabledTextStyles(config).length > 0 && mayContainStyledAttributes(text));
}

/** Add what the file of a note tells about an element without a source. */
async function addSource(context: ReadingModeContext): Promise<ReadingModeContext> {
    const { app, config, sourcePath } = context;
    const shownSource = await readShownSource(context);
    const text = shownSource ?? await readNote(app, sourcePath);
    return text === undefined ? context : {
        ...context,
        shownSource,
        examples: SourceNumbering.ofDocument(readDocumentExamples(text, config)),
        labels: readDocumentLabels(text, config),
        divLabels: readSourceDivs(text, config).labels
    };
}
