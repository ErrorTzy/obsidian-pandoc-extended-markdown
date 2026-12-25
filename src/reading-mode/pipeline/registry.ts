import { pluginStateManager } from '../../core/state/pluginStateManager';

import { findFragmentExamples } from '../../shared/rendering/fragmentExamples';
import { updateFencedDivLabels } from '../../shared/utils/documentDivs';
import { readDocumentLabels } from '../features/custom-labels/documentLabels';
import { readShownLabels } from '../features/custom-labels/labelItems';
import {
    RenderedNumbering,
    SourceNumbering,
    createExampleContext,
    readDocumentExamples
} from '../features/example-lists/exampleNumbering';
import { readSourceDivs } from '../features/fenced-divs/sourceDivs';
import { getDocumentLines } from '../utils/documentAnalysis';
import { ReadingModePipeline } from './ReadingModePipeline';
import { createInlineProcessors } from './inline/createInlineProcessors';
import { CustomLabelListProcessor } from './processors/customLabelListProcessor';
import { DefinitionListNormalizationProcessor } from './processors/definitionListNormalizationProcessor';
import { EscapedTextProcessor } from './processors/escapedTextProcessor';
import { ExtendedListBlockProcessor } from './processors/extendedListBlockProcessor';
import { FencedDivBlockProcessor } from './processors/fencedDivBlockProcessor';
import { InlineTextEngineProcessor } from './processors/inlineTextProcessor';
import { NativeListSpacingProcessor } from './processors/nativeListSpacingProcessor';
import { TextStyleProcessor } from './processors/textStyleProcessor';
import { UnorderedListMarkerProcessor } from './processors/unorderedListMarkerProcessor';
import { ReadingModeContext } from './types';

export function createDefaultReadingModePipeline(): ReadingModePipeline {
    const pipeline = new ReadingModePipeline();

    pipeline.registerProcessor(new EscapedTextProcessor());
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
        counters.examples = readDocumentExamples(sectionInfo.text, config);
        counters.labels = readDocumentLabels(sectionInfo.text, config);
    }
    // The cells of a table in the editor are not in the source as they are rendered.
    const fragment = findFragmentExamples(element);
    const examples = fragment
        ? new SourceNumbering(fragment)
        : counters.examples
            ? SourceNumbering.ofDocument(counters.examples)
            : new RenderedNumbering(sourcePath);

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
        ...createExampleContext(examples, config),
        labels: counters.labels ?? readShownLabels(element)
    };
}
