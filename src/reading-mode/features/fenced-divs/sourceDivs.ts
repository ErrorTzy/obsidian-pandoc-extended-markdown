import type { ProcessorConfig } from '../../../shared/types/processorConfig';

import { DocumentDivs } from '../../../shared/utils/documentDivs';
import { getDocumentLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';

/** Get the fenced divs of a note, which its sections share. */
export const readSourceDivs = createDocumentCache((text: string, config: ProcessorConfig) =>
    DocumentDivs.read(getDocumentLines(text), config));
