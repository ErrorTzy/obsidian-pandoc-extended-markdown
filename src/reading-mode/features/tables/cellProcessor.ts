import type { NumberedExample } from '../../../shared/utils/exampleNumbers';
import type { ReadingModeContext, ReadingModeProcessor } from '../../pipeline/types';

import { ReadingModePipeline } from '../../pipeline/ReadingModePipeline';
import { createInlineProcessors } from '../../pipeline/inline/createInlineProcessors';
import { CustomLabelListProcessor } from '../../pipeline/processors/customLabelListProcessor';
import { ExtendedListBlockProcessor } from '../../pipeline/processors/extendedListBlockProcessor';
import { InlineTextEngineProcessor } from '../../pipeline/processors/inlineTextProcessor';
import { readDocumentLabels } from '../custom-labels/documentLabels';
import {
    SourceNumbering,
    createExampleContext,
    readDocumentExamples
} from '../example-lists/exampleNumbering';

/** Processes the list and inline syntax of this plugin in a rendered cell. */
export type CellProcessor = (element: HTMLElement) => void;

/**
 * Cells are not lines of the document, and need nothing which waits for the preview. Their
 * examples are found by their text, among those of the table if they are known.
 */
export function createTableCellProcessor(
    context: ReadingModeContext,
    ownExamples?: readonly NumberedExample[]
): CellProcessor {
    return createPartProcessor(context, ownExamples, [
        new ExtendedListBlockProcessor(),
        new CustomLabelListProcessor(),
        createInlineProcessor()
    ]);
}

/** Create a processor for text whose lists are known already, so that others are just text. */
export function createTextProcessor(context: ReadingModeContext): CellProcessor {
    return createPartProcessor(context, undefined, [
        new CustomLabelListProcessor(),
        createInlineProcessor()
    ]);
}

/** Create processors for a definition list, whose terms and definitions are rendered on their own. */
export function createDefinitionProcessors(
    context: ReadingModeContext,
    { startLine, endLine }: { startLine: number; endLine: number }
): { processTerm: CellProcessor; processBody: CellProcessor } {
    const { config, fullSource } = context;
    const document = readDocumentExamples(fullSource ?? '', config);
    const own = document.getInLines(startLine, endLine);
    // The context can be that of an earlier version of the note, with other numbers.
    const listContext = fullSource === undefined ? context : {
        ...context,
        ...createExampleContext(new SourceNumbering({ document, own }), config),
        labels: readDocumentLabels(fullSource, config)
    };
    return {
        processTerm: createTextProcessor(listContext),
        // Definitions in a definition are known already, so that others are just text.
        processBody: createTableCellProcessor({
            ...listContext,
            config: { ...config, enableDefinitionLists: false }
        })
    };
}

function createInlineProcessor(): ReadingModeProcessor {
    return new InlineTextEngineProcessor(createInlineProcessors());
}

function createPartProcessor(
    context: ReadingModeContext,
    ownExamples: readonly NumberedExample[] | undefined,
    processors: readonly ReadingModeProcessor[]
): CellProcessor {
    const { examples } = context;
    const pipeline = new ReadingModePipeline();
    processors.forEach(processor => pipeline.registerProcessor(processor));
    const partContext: ReadingModeContext = {
        ...context,
        app: undefined,
        examples: examples instanceof SourceNumbering ? examples.forPart(ownExamples) : examples,
        section: null,
        sectionInfo: null,
        fullSource: undefined,
        validationLines: []
    };
    return element => pipeline.process({ ...partContext, element });
}
