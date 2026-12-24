import { MarkdownPostProcessorContext } from 'obsidian';

import { ExtendedPostProcessorContext, SectionInfo } from '../shared/types/obsidian-extended';
import { ProcessorConfig } from '../shared/types/processorConfig';
import { getEnabledTextStyles, mayContainStyledAttributes } from '../shared/textStyles/textStyles';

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
    if (!needsShownSource(readingContext)) {
        return processWithTables(readingContext, runPipeline);
    }
    return readShownSource(readingContext).then(shownSource =>
        processWithTables({ ...readingContext, shownSource }, runPipeline));
}

/** Whether an element has syntax whose rendered text can also be that of other source. */
function needsShownSource(context: ReadingModeContext): boolean {
    return !context.sectionInfo && isShownFromFile(context) &&
        getEnabledTextStyles(context.config).length > 0 &&
        mayContainStyledAttributes(context.element.textContent ?? '');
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
