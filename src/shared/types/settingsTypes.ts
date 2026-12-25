/**
 * Settings and state-related type definitions for the Pandoc Extended Markdown plugin.
 */
import type { DocumentLabels } from '../utils/documentLabels';
import type { DocumentExamples } from '../utils/exampleNumbers';
import {
    DEFAULT_ORDERED_LIST_MARKER_ORDER,
    OrderedListMarkerStyle,
    normalizeOrderedListMarkerOrder
} from './orderedListTypes';
import { PANELS, PanelId, PanelInfo, normalizePanelOrder } from './panelTypes';
import {
    DEFAULT_UNORDERED_LIST_MARKER_ORDER,
    UnorderedListMarker,
    normalizeUnorderedListMarkerOrder
} from './unorderedListTypes';
import { FencedDivReference } from './fencedDivTypes';
import { normalizePandocExportSettings } from '../../pandoc/core/settings/settings';
import type { PandocExportSettings } from '../../pandoc/core/export/types';

/**
 * View modes supported by the plugin
 */
export type ViewMode = "reading" | "live" | "source";

/**
 * Document-specific counters and data
 */
export interface DocumentCounters {
    /** The examples in the latest known source of the document. */
    examples?: DocumentExamples;
    /** The custom labels in the latest known source of the document. */
    labels?: DocumentLabels;
    exampleCounter: number;                // Only counts examples while the source is not known
    exampleMap: Map<string, number>;      // Maps example labels to numbers
    exampleContent: Map<string, string>;   // Maps example labels to content
    hashCounter: number;                   // Counter for hash auto-numbering lists
    fencedDivLabels: Map<string, FencedDivReference>; // Maps fenced div ids to display metadata
}

/**
 * View state tracking per leaf
 */
export interface ViewState {
    mode: ViewMode;
    filePath: string | null;
}

/**
 * Mode change event data
 */
export interface ModeChangeEvent {
    leafId: string;
    previousMode: ViewMode | null;
    currentMode: ViewMode;
    previousPath: string | null;
    currentPath: string | null;
}

/**
 * Settings interface for the Pandoc Extended Markdown plugin.
 */
export interface PandocExtendedMarkdownSettings {
    enableListsWithoutPrecedingBlankline: boolean;
    enableReadableFencedDivSyntax: boolean;
    autoRenumberLists: boolean;
    enableHashAutoNumber?: boolean;
    enableFancyLists?: boolean;
    enableExampleLists?: boolean;
    enableDefinitionLists?: boolean;
    enableFencedDivs?: boolean;
    enableFencedDivExtras?: boolean;
    enableSuperscript?: boolean;
    enableSubscript?: boolean;
    enableUnderline?: boolean;
    enableSmallCaps?: boolean;
    enableSmartDashes?: boolean;
    enablePipeTables?: boolean;
    enableSimpleTables?: boolean;
    enableMultilineTables?: boolean;
    enableGridTables?: boolean;
    enableTableCaptions?: boolean;
    enableTableAttributes?: boolean;
    enableCustomLabelLists?: boolean;
    enableUnorderedListMarkerCycling?: boolean;
    enableUnorderedListMarkerStyles?: boolean;
    unorderedListMarkerOrder: UnorderedListMarker[];
    enableOrderedListMarkerCycling?: boolean;
    orderedListMarkerOrder: OrderedListMarkerStyle[];
    enableListPanel: boolean;
    panelOrder: PanelId[];
    pandocExport?: PandocExportSettings;
}

/** Persisted settings accepted while migrating from the former inverted flag. */
export type StoredPandocExtendedMarkdownSettings =
    Partial<PandocExtendedMarkdownSettings> & {
        enforcePandocListSpacing?: boolean;
    };

export const DEFAULT_SETTINGS: PandocExtendedMarkdownSettings = {
    enableListsWithoutPrecedingBlankline: true,
    enableReadableFencedDivSyntax: true,
    autoRenumberLists: true,
    enableHashAutoNumber: true,
    enableFancyLists: true,
    enableExampleLists: true,
    enableDefinitionLists: true,
    enableFencedDivs: true,
    enableFencedDivExtras: true,
    enableSuperscript: true,
    enableSubscript: true,
    enableUnderline: true,
    enableSmallCaps: true,
    enableSmartDashes: true,
    enablePipeTables: true,
    enableSimpleTables: true,
    enableMultilineTables: true,
    enableGridTables: true,
    enableTableCaptions: true,
    enableTableAttributes: true,
    enableCustomLabelLists: true,
    enableUnorderedListMarkerCycling: true,
    enableUnorderedListMarkerStyles: true,
    unorderedListMarkerOrder: [...DEFAULT_UNORDERED_LIST_MARKER_ORDER],
    enableOrderedListMarkerCycling: true,
    orderedListMarkerOrder: [...DEFAULT_ORDERED_LIST_MARKER_ORDER],
    enableListPanel: true,
    panelOrder: normalizePanelOrder(),
    pandocExport: normalizePandocExportSettings()
};

export type SyntaxFeatureSettingKey =
    | 'enableHashAutoNumber'
    | 'enableFancyLists'
    | 'enableExampleLists'
    | 'enableDefinitionLists'
    | 'enableFencedDivs'
    | 'enableFencedDivExtras'
    | 'enableSuperscript'
    | 'enableSubscript'
    | 'enableUnderline'
    | 'enableSmallCaps'
    | 'enableSmartDashes'
    | 'enablePipeTables'
    | 'enableSimpleTables'
    | 'enableMultilineTables'
    | 'enableGridTables'
    | 'enableTableCaptions'
    | 'enableTableAttributes'
    | 'enableCustomLabelLists'
    | 'enableUnorderedListMarkerCycling'
    | 'enableUnorderedListMarkerStyles'
    | 'enableOrderedListMarkerCycling';

export function isSyntaxFeatureEnabled(
    settings: Partial<PandocExtendedMarkdownSettings>,
    key: SyntaxFeatureSettingKey
): boolean {
    return settings[key] ?? DEFAULT_SETTINGS[key] ?? false;
}

export function isCustomLabelListsEnabled(
    settings: Partial<PandocExtendedMarkdownSettings>
): boolean {
    return isSyntaxFeatureEnabled(settings, 'enableCustomLabelLists');
}

export function isFencedDivExtrasEnabled(
    settings: Partial<PandocExtendedMarkdownSettings>
): boolean {
    return isSyntaxFeatureEnabled(settings, 'enableFencedDivs') &&
        isSyntaxFeatureEnabled(settings, 'enableFencedDivExtras');
}

/** Get the panels in their order, without those whose syntax is turned off. */
export function getEnabledPanels(settings: PandocExtendedMarkdownSettings): PanelInfo[] {
    return settings.panelOrder.flatMap(id => PANELS.filter(panel => panel.id === id))
        .filter(({ feature }) => !feature || isSyntaxFeatureEnabled(settings, feature));
}

export function normalizeSettings(
    settings?: StoredPandocExtendedMarkdownSettings
): PandocExtendedMarkdownSettings {
    const sourceSettings = settings ?? {};
    const normalized: PandocExtendedMarkdownSettings = {
        enableListsWithoutPrecedingBlankline:
            sourceSettings.enableListsWithoutPrecedingBlankline ??
            invertLegacyListSpacingSetting(sourceSettings.enforcePandocListSpacing) ??
            DEFAULT_SETTINGS.enableListsWithoutPrecedingBlankline,
        enableReadableFencedDivSyntax: sourceSettings.enableReadableFencedDivSyntax ??
            DEFAULT_SETTINGS.enableReadableFencedDivSyntax,
        autoRenumberLists: sourceSettings.autoRenumberLists ?? DEFAULT_SETTINGS.autoRenumberLists,
        enableHashAutoNumber: isSyntaxFeatureEnabled(sourceSettings, 'enableHashAutoNumber'),
        enableFancyLists: isSyntaxFeatureEnabled(sourceSettings, 'enableFancyLists'),
        enableExampleLists: isSyntaxFeatureEnabled(sourceSettings, 'enableExampleLists'),
        enableDefinitionLists: isSyntaxFeatureEnabled(sourceSettings, 'enableDefinitionLists'),
        enableFencedDivs: isSyntaxFeatureEnabled(sourceSettings, 'enableFencedDivs'),
        enableFencedDivExtras: isSyntaxFeatureEnabled(sourceSettings, 'enableFencedDivExtras'),
        enableSuperscript: isSyntaxFeatureEnabled(sourceSettings, 'enableSuperscript'),
        enableSubscript: isSyntaxFeatureEnabled(sourceSettings, 'enableSubscript'),
        enableUnderline: isSyntaxFeatureEnabled(sourceSettings, 'enableUnderline'),
        enableSmallCaps: isSyntaxFeatureEnabled(sourceSettings, 'enableSmallCaps'),
        enableSmartDashes: isSyntaxFeatureEnabled(sourceSettings, 'enableSmartDashes'),
        enablePipeTables: isSyntaxFeatureEnabled(sourceSettings, 'enablePipeTables'),
        enableSimpleTables: isSyntaxFeatureEnabled(sourceSettings, 'enableSimpleTables'),
        enableMultilineTables: isSyntaxFeatureEnabled(sourceSettings, 'enableMultilineTables'),
        enableGridTables: isSyntaxFeatureEnabled(sourceSettings, 'enableGridTables'),
        enableTableCaptions: isSyntaxFeatureEnabled(sourceSettings, 'enableTableCaptions'),
        enableTableAttributes: isSyntaxFeatureEnabled(sourceSettings, 'enableTableAttributes'),
        enableCustomLabelLists: isSyntaxFeatureEnabled(sourceSettings, 'enableCustomLabelLists'),
        enableUnorderedListMarkerCycling: isSyntaxFeatureEnabled(sourceSettings, 'enableUnorderedListMarkerCycling'),
        enableUnorderedListMarkerStyles: isSyntaxFeatureEnabled(sourceSettings, 'enableUnorderedListMarkerStyles'),
        unorderedListMarkerOrder: normalizeUnorderedListMarkerOrder(sourceSettings.unorderedListMarkerOrder),
        enableOrderedListMarkerCycling: isSyntaxFeatureEnabled(sourceSettings, 'enableOrderedListMarkerCycling'),
        orderedListMarkerOrder: normalizeOrderedListMarkerOrder(sourceSettings.orderedListMarkerOrder),
        enableListPanel: sourceSettings.enableListPanel ?? DEFAULT_SETTINGS.enableListPanel,
        panelOrder: normalizePanelOrder(sourceSettings.panelOrder),
        pandocExport: normalizePandocExportSettings(sourceSettings.pandocExport)
    };

    return normalized;
}

function invertLegacyListSpacingSetting(value: boolean | undefined): boolean | undefined {
    return value === undefined ? undefined : !value;
}
