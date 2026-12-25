import type { PandocBlockOptions } from '../tables/blockWalker';
import type { SettingSwitches } from '../types/settingsTypes';

import { parseFencedDivOpening } from '../../live-preview/pipeline/structural/fencedDiv/parser';

import { isSyntaxFeatureEnabled } from '../types/settingsTypes';

export function createTableOptions(settings: Partial<SettingSwitches>): PandocBlockOptions {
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
        listsInterruptParagraphs: isSyntaxFeatureEnabled(settings, 'enableListsWithoutPrecedingBlankline'),
        isFencedDivOpening: line => parseFencedDivOpening(line, settings) !== null
    };
}
