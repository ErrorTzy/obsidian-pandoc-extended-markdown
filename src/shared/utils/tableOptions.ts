import type { PandocBlockOptions } from '../tables/blockWalker';
import type { PandocExtendedMarkdownSettings } from '../types/settingsTypes';

import { parseFencedDivOpening } from '../../live-preview/pipeline/structural/fencedDiv/parser';

import { isSyntaxFeatureEnabled } from '../types/settingsTypes';

/** Settings which decide what the table parsers recognize. */
export type TableSettings = Pick<PandocExtendedMarkdownSettings,
    | 'enableListsWithoutPrecedingBlankline'
    | 'enableReadableFencedDivSyntax'
    | 'enableFencedDivs'
    | 'enableDefinitionLists'
    | 'enableHashAutoNumber'
    | 'enablePipeTables'
    | 'enableSimpleTables'
    | 'enableMultilineTables'
    | 'enableGridTables'
    | 'enableTableCaptions'
    | 'enableTableAttributes'
>;

export function createTableOptions(settings: TableSettings): PandocBlockOptions {
    return {
        pipeTables: isSyntaxFeatureEnabled(settings, 'enablePipeTables'),
        simpleTables: isSyntaxFeatureEnabled(settings, 'enableSimpleTables'),
        multilineTables: isSyntaxFeatureEnabled(settings, 'enableMultilineTables'),
        gridTables: isSyntaxFeatureEnabled(settings, 'enableGridTables'),
        tableCaptions: isSyntaxFeatureEnabled(settings, 'enableTableCaptions'),
        tableAttributes: isSyntaxFeatureEnabled(settings, 'enableTableAttributes'),
        definitionLists: isSyntaxFeatureEnabled(settings, 'enableDefinitionLists'),
        hashLists: isSyntaxFeatureEnabled(settings, 'enableHashAutoNumber'),
        fencedDivs: isSyntaxFeatureEnabled(settings, 'enableFencedDivs'),
        listsInterruptParagraphs: settings.enableListsWithoutPrecedingBlankline,
        isFencedDivOpening: line => parseFencedDivOpening(line, settings) !== null
    };
}
