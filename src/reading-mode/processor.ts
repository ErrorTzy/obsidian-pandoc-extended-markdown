import { App, MarkdownPostProcessorContext, TFile } from 'obsidian';

import { findFragmentExamples } from '../shared/rendering/fragmentExamples';
import { ExtendedPostProcessorContext, SectionInfo } from '../shared/types/obsidian-extended';
import { ProcessorConfig } from '../shared/types/processorConfig';
import { getEnabledTextStyles, mayContainStyledAttributes } from '../shared/textStyles/textStyles';

import { readDocumentLabels } from './features/custom-labels/documentLabels';
import { processLabelSection, refreshLabelPreviews } from './features/custom-labels/labelPreviews';
import { SourceNumbering, readDocumentExamples } from './features/example-lists/exampleNumbering';
import { processExampleSection, refreshExamplePreviews } from './features/example-lists/examplePreviews';
import { refreshFencedDivPreviews } from './features/fenced-divs/divPreviews';
import { readSourceDivs } from './features/fenced-divs/sourceDivs';
import { processWithTables, refreshTablePreviews } from './features/tables/processor';
import { refreshListMarkerPreviews } from './features/unordered-lists/markerPreviews';
import {
    createDefaultReadingModePipeline,
    createReadingModeContext
} from './pipeline/registry';
import { isShownFromFile, readShownSource } from './pipeline/shownSource';
import { readFullSourceText } from './pipeline/sourceText';
import { ObsidianAppLike, ReadingModeContext } from './pipeline/types';

export function processReadingMode(
    element: HTMLElement, 
    context: MarkdownPostProcessorContext, 
    config: ProcessorConfig,
    app?: ObsidianAppLike
): Promise<void> | void {
    const readingContext = createReadingModeContext(element, context, config, app);
    processExampleSection(readingContext);
    processLabelSection(readingContext);
    if (!needsSource(readingContext)) {
        return processWithTables(readingContext, runPipeline);
    }
    return withSource(readingContext).then(context => processWithTables(context, runPipeline));
}

/**
 * Update open previews, for which Obsidian does not always render something after an edit.
 * Only those of the changed file are updated if one is given.
 */
export function refreshReadingPreviews(app: App, changedFile?: TFile): void {
    [
        refreshTablePreviews,
        refreshFencedDivPreviews,
        refreshExamplePreviews,
        refreshLabelPreviews,
        // Items in fenced divs have the lines which those give them.
        refreshListMarkerPreviews
    ].forEach(refresh => refresh(app, changedFile));
}

/** Whether an element has syntax which cannot be told from what Obsidian rendered. */
function needsSource(context: ReadingModeContext): boolean {
    const { config, counters, element, sectionInfo } = context;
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
        return hasNumbers && counters.examples === undefined;
    }
    return hasNumbers ||
        (config.enableUnorderedListMarkerStyles && element.querySelector('ul') !== null) ||
        (getEnabledTextStyles(config).length > 0 && mayContainStyledAttributes(text));
}

/** Add what the file of a note tells about an element without a source. */
async function withSource(context: ReadingModeContext): Promise<ReadingModeContext> {
    const { app, config, sourcePath } = context;
    const shownSource = await readShownSource(context);
    const text = shownSource ?? await readFullSourceText(sourcePath, app);
    return text === undefined ? context : {
        ...context,
        shownSource,
        examples: SourceNumbering.ofDocument(readDocumentExamples(text, config)),
        labels: readDocumentLabels(text, config),
        divLabels: readSourceDivs(text, config).labels
    };
}

/** Process an element, whose source may have changed since its context was created. */
function runPipeline(context: ReadingModeContext, sectionInfo?: SectionInfo): void {
    const current = context.sectionInfo;
    const isUnchanged = !sectionInfo || (current?.text === sectionInfo.text &&
        current.lineStart === sectionInfo.lineStart && current.lineEnd === sectionInfo.lineEnd);
    createDefaultReadingModePipeline().process(
        isUnchanged ? context : withSectionInfo(context, sectionInfo)
    );
}

function withSectionInfo(context: ReadingModeContext, sectionInfo: SectionInfo): ReadingModeContext {
    const { element, postProcessorContext, config, app } = context;
    const { containerEl } = postProcessorContext as ExtendedPostProcessorContext;
    const sectionContext: MarkdownPostProcessorContext & ExtendedPostProcessorContext = {
        docId: postProcessorContext.docId,
        sourcePath: postProcessorContext.sourcePath,
        frontmatter: postProcessorContext.frontmatter as unknown,
        addChild: child => postProcessorContext.addChild(child),
        getSectionInfo: () => sectionInfo,
        containerEl
    };
    return createReadingModeContext(element, sectionContext, config, app);
}
