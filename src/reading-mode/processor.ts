import { MarkdownPostProcessorContext } from 'obsidian';

import { ExtendedPostProcessorContext, SectionInfo } from '../shared/types/obsidian-extended';
import { ProcessorConfig } from '../shared/types/processorConfig';
import { getEnabledTextStyles, mayContainStyledAttributes } from '../shared/textStyles/textStyles';

import { readDocumentLabels } from './features/custom-labels/documentLabels';
import { processLabelSection } from './features/custom-labels/labelPreviews';
import {
    SourceNumbering,
    createExampleContext,
    readDocumentExamples
} from './features/example-lists/exampleNumbering';
import { processExampleSection } from './features/example-lists/examplePreviews';
import { processWithTables } from './features/tables/processor';
import {
    createDefaultReadingModePipeline,
    createReadingModeContext
} from './pipeline/registry';
import { isShownFromFile, readShownSource } from './pipeline/shownSource';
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
    if (!needsShownSource(readingContext)) {
        return processWithTables(readingContext, runPipeline);
    }
    return readShownSource(readingContext).then(shownSource =>
        processWithTables(withShownSource(readingContext, shownSource), runPipeline));
}

/** Whether an element has syntax which cannot be told from what Obsidian rendered. */
function needsShownSource(context: ReadingModeContext): boolean {
    if (context.sectionInfo || !isShownFromFile(context)) {
        return false;
    }
    const { config } = context;
    const text = context.element.textContent ?? '';
    return (config.enableExampleLists !== false && text.includes('(@')) ||
        (config.enableCustomLabelLists === true && text.includes('{::')) ||
        (config.enableUnorderedListMarkerStyles !== false && context.element.querySelector('ul') !== null) ||
        (getEnabledTextStyles(config).length > 0 && mayContainStyledAttributes(text));
}

function withShownSource(context: ReadingModeContext, shownSource?: string): ReadingModeContext {
    const { config } = context;
    return shownSource === undefined ? context : {
        ...context,
        shownSource,
        ...createExampleContext(
            SourceNumbering.ofDocument(readDocumentExamples(shownSource, config)), config),
        labels: readDocumentLabels(shownSource, config)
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
