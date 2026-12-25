import type { ProcessorConfig } from '../../../shared/types/processorConfig';

import { DocumentLabels } from '../../../shared/document/documentLabels';
import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { createDocumentCache } from '../../utils/documentCache';

/** Read the custom labels of a document, which all of its sections share. */
export const readDocumentLabels = createDocumentCache((text: string, config: ProcessorConfig) =>
    DocumentLabels.read(config.enableCustomLabelLists ? text : '', createBlockOptions(config)));
