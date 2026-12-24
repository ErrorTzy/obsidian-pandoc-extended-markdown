import { pluginStateManager } from '../../core/state/pluginStateManager';

import { readSourceDivs, updateFencedDivLabels } from '../features/fenced-divs/sourceDivs';
import { getDocumentLines } from '../utils/documentAnalysis';
import { ReadingModePipeline } from './ReadingModePipeline';
import { createInlineProcessors } from './inline/createInlineProcessors';
import { CustomLabelListProcessor } from './processors/customLabelListProcessor';
import { DefinitionListNormalizationProcessor } from './processors/definitionListNormalizationProcessor';
import { ExtendedListBlockProcessor } from './processors/extendedListBlockProcessor';
import { FencedDivBlockProcessor } from './processors/fencedDivBlockProcessor';
import { InlineTextEngineProcessor } from './processors/inlineTextProcessor';
import { NativeListSpacingProcessor } from './processors/nativeListSpacingProcessor';
import { TextStyleProcessor } from './processors/textStyleProcessor';
import { UnorderedListMarkerProcessor } from './processors/unorderedListMarkerProcessor';
import { ReadingModeContext } from './types';

export function createDefaultReadingModePipeline(): ReadingModePipeline {
    const pipeline = new ReadingModePipeline();

    pipeline.registerProcessor(new UnorderedListMarkerProcessor());
    pipeline.registerProcessor(new NativeListSpacingProcessor());
    pipeline.registerProcessor(new DefinitionListNormalizationProcessor());
    pipeline.registerProcessor(new FencedDivBlockProcessor());
    pipeline.registerProcessor(new ExtendedListBlockProcessor());
    pipeline.registerProcessor(new InlineTextEngineProcessor(createInlineProcessors()));
    pipeline.registerProcessor(new CustomLabelListProcessor());
    pipeline.registerProcessor(new TextStyleProcessor());

    return pipeline;
}

export function createReadingModeContext(
    element: HTMLElement,
    postProcessorContext: ReadingModeContext['postProcessorContext'],
    config: ReadingModeContext['config'],
    app?: ReadingModeContext['app']
): ReadingModeContext {
    const sourcePath = postProcessorContext.sourcePath || 'unknown';
    const section = element.closest<HTMLElement>('.markdown-preview-section');
    const sectionInfo = postProcessorContext.getSectionInfo?.(element) ??
        (section ? postProcessorContext.getSectionInfo?.(section) : null) ??
        null;
    const counters = pluginStateManager.getDocumentCounters(sourcePath);
    if (sectionInfo?.text) {
        updateFencedDivLabels(counters.fencedDivLabels, readSourceDivs(sectionInfo.text, config));
    }

    return {
        element,
        postProcessorContext,
        section,
        sectionInfo,
        sourcePath,
        config,
        app,
        counters,
        validationLines: sectionInfo?.text ? getDocumentLines(sectionInfo.text) : [],
        renderContext: {
            strictLineBreaks: config.strictLineBreaks,
            getExampleNumber: (label: string) =>
                pluginStateManager.getLabeledExampleNumber(sourcePath, label),
            getExampleContent: (label: string) =>
                pluginStateManager.getLabeledExampleContent(sourcePath, label)
        }
    };
}
