import { pluginStateManager } from '../../core/state/pluginStateManager';
import type { FencedDivReference } from '../../shared/types/fencedDivTypes';

import { extractFencedDivs } from '../../shared/extractors/fencedDivExtractor';

import { getDocumentLines } from '../utils/documentAnalysis';
import { createDocumentCache } from '../utils/documentCache';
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
    hydrateFencedDivLabelsFromSource(sectionInfo?.text || '', config, counters.fencedDivLabels);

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

type FencedDivLabels = ReadingModeContext['counters']['fencedDivLabels'];

const getFencedDivs = createDocumentCache(extractFencedDivs);

/** The divs whose labels were added last, with one of the references for them. */
const hydratedDivs = new WeakMap<FencedDivLabels, {
    items: ReturnType<typeof getFencedDivs>;
    reference: FencedDivReference;
}>();

function hydrateFencedDivLabelsFromSource(
    source: string,
    config: ReadingModeContext['config'],
    labels: FencedDivLabels
): void {
    if (!source || config.enableFencedDivs === false || config.enableFencedDivExtras === false) {
        return;
    }

    const items = getFencedDivs(source, config);
    const hydrated = hydratedDivs.get(labels);
    // Labels are only removed all at once, so the others are still there too.
    if (hydrated?.items === items &&
        labels.get(hydrated.reference.label) === hydrated.reference) {
        return;
    }

    for (const item of items) {
        if (!item.label || labels.has(item.label)) {
            continue;
        }

        labels.set(item.label, {
            label: item.label,
            title: item.title,
            titleTemplate: item.title,
            displayName: item.referenceText,
            typeLabel: item.typeLabel,
            typeKey: item.typeKey,
            number: item.number,
            numberParts: item.numberParts,
            numberingEnabled: item.numberingEnabled,
            referenceText: item.referenceText,
            blockTitleText: item.blockTitleText,
            lineNumber: item.lineNumber + 1,
            classes: item.classes,
            // Joining the lines of nested divs takes long, and few contents are shown.
            get content() {
                return item.content;
            }
        });
    }

    const label = items.find(item => item.label)?.label;
    const reference = label === undefined ? undefined : labels.get(label);
    if (reference) {
        hydratedDivs.set(labels, { items, reference });
    }
}
