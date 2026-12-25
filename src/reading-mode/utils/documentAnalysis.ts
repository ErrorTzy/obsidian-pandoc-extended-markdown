/**
 * What the sections of a document share. Obsidian processes each section on its own, but
 * gives all of them the text of the whole document, which is too long to read each time.
 */
import type { ProcessorConfig } from '../../shared/types/processorConfig';
import type { ListBlockAnalysis } from '../../shared/utils/listBlockValidator';

import { ListBlockValidator } from '../../shared/utils/listBlockValidator';
import { createDocumentCache } from './documentCache';

type ListSpacingSettings = Pick<ProcessorConfig, 'enableListsWithoutPrecedingBlankline'>;

const splitLines = createDocumentCache((text: string, _config: null) => text.split('\n'));

const analyzeLists = createDocumentCache((text: string, settings: ListSpacingSettings) =>
    ListBlockValidator.analyzeListBlocks(getDocumentLines(text), settings, true));

export function getDocumentLines(text: string): string[] {
    return splitLines(text, null);
}

export function getDocumentListAnalysis(
    text: string,
    { enableListsWithoutPrecedingBlankline }: ListSpacingSettings
): ListBlockAnalysis {
    return analyzeLists(text, { enableListsWithoutPrecedingBlankline });
}
