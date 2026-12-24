/**
 * What the sections of a document share. Obsidian processes each section on its own, but
 * gives all of them the text of the whole document, which is too long to read each time.
 */
import type { ListBlockAnalysis } from '../../shared/utils/listBlockValidator';

import { ListBlockValidator } from '../../shared/utils/listBlockValidator';
import { projectPandocFootnoteBodies } from '../../shared/utils/pandocFootnoteBodies';
import {
    findPandocDefinitionListBlocks,
    isStandalonePandocDefinitionList
} from '../features/definition-lists/sourceParser';
import type {
    DefinitionListSpacingSettings,
    PandocDefinitionListBlock
} from '../features/definition-lists/sourceParser';
import { createDocumentCache, createLinesCache } from './documentCache';

interface DocumentDefinitionLists {
    blocks: PandocDefinitionListBlock[];
    /** Whether the document has nothing else than definition lists. */
    isStandalone: boolean;
}

const splitLines = createDocumentCache((text: string, _config: null) => text.split('\n'));

const analyzeLists = createDocumentCache((text: string, settings: DefinitionListSpacingSettings) =>
    ListBlockValidator.analyzeListBlocks(getDocumentLines(text), settings, true));

const readDefinitionLists = createDocumentCache((
    text: string,
    settings: DefinitionListSpacingSettings
): DocumentDefinitionLists => {
    const blocks = findPandocDefinitionListBlocks(text, settings);
    return { blocks, isStandalone: isStandalonePandocDefinitionList(text, blocks) };
});

export function getDocumentLines(text: string): string[] {
    return splitLines(text, null);
}

export function getDocumentListAnalysis(
    text: string,
    { enableListsWithoutPrecedingBlankline }: DefinitionListSpacingSettings
): ListBlockAnalysis {
    return analyzeLists(text, { enableListsWithoutPrecedingBlankline });
}

export function getDocumentDefinitionLists(
    text: string,
    { enableListsWithoutPrecedingBlankline }: DefinitionListSpacingSettings
): DocumentDefinitionLists {
    return readDefinitionLists(text, { enableListsWithoutPrecedingBlankline });
}

/** Get the lines of footnotes, which Obsidian shows at the end instead of in their section. */
export const getFootnoteLines = createLinesCache((lines): ReadonlySet<number> =>
    new Set(projectPandocFootnoteBodies(lines).footnoteBodies
        .flatMap(({ sourceIndices }) => sourceIndices)));
