import type { NumberedExample } from '../../../shared/utils/exampleNumbers';
import type { ReadingModeContext } from '../../pipeline/types';

import { ReadingModePipeline } from '../../pipeline/ReadingModePipeline';
import { createInlineProcessors } from '../../pipeline/inline/createInlineProcessors';
import { ExtendedListBlockProcessor } from '../../pipeline/processors/extendedListBlockProcessor';
import { InlineTextEngineProcessor } from '../../pipeline/processors/inlineTextProcessor';
import { SourceNumbering } from '../example-lists/exampleNumbering';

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
    const { examples } = context;
    const pipeline = new ReadingModePipeline();
    pipeline.registerProcessor(new ExtendedListBlockProcessor());
    pipeline.registerProcessor(new InlineTextEngineProcessor(createInlineProcessors()));
    const cellContext: ReadingModeContext = {
        ...context,
        app: undefined,
        examples: examples instanceof SourceNumbering ? examples.forPart(ownExamples) : examples,
        section: null,
        sectionInfo: null,
        fullSource: undefined,
        validationLines: []
    };
    return element => pipeline.process({ ...cellContext, element });
}
