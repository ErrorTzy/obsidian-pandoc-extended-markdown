import type { ProcessorConfig } from '../../../shared/types/processorConfig';

import { DocumentLabels } from '../../../shared/utils/documentLabels';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { createDocumentCache } from '../../utils/documentCache';

/** Read the custom labels of a document, which all of its sections share. */
export const readDocumentLabels = createDocumentCache((text: string, config: ProcessorConfig) =>
    DocumentLabels.read(config.enableCustomLabelLists ? text : '', createTableOptions(config)));
