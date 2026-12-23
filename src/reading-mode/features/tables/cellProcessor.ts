import type { ReadingModeContext } from '../../pipeline/types';

import { ReadingModePipeline } from '../../pipeline/ReadingModePipeline';
import { createInlineProcessors } from '../../pipeline/inline/createInlineProcessors';
import { ExtendedListBlockProcessor } from '../../pipeline/processors/extendedListBlockProcessor';
import { InlineTextEngineProcessor } from '../../pipeline/processors/inlineTextProcessor';

/** Processes the list and inline syntax of this plugin in a rendered cell. */
export type CellProcessor = (element: HTMLElement) => void;

/** Cells are not lines of the document, and need nothing which waits for the preview. */
export function createTableCellProcessor(context: ReadingModeContext): CellProcessor {
    const pipeline = new ReadingModePipeline();
    pipeline.registerProcessor(new ExtendedListBlockProcessor());
    pipeline.registerProcessor(new InlineTextEngineProcessor(createInlineProcessors()));
    return element => pipeline.process({
        ...context,
        element,
        app: undefined,
        section: null,
        sectionInfo: null,
        fullSource: undefined,
        validationLines: []
    });
}
