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
 * All switches with their defaults. The other types and functions follow from this table, so that a
 * new switch only needs its text in `SETTINGS_UI` and a toggle in the settings tab.
 */
const SWITCH_DEFAULTS = {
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
    enableOrderedListMarkerCycling: true,
    enableListPanel: true
};

export type SettingSwitch = keyof typeof SWITCH_DEFAULTS;
export type SettingSwitches = Record<SettingSwitch, boolean>;

export interface PandocExtendedMarkdownSettings extends SettingSwitches {
    unorderedListMarkerOrder: UnorderedListMarker[];
    orderedListMarkerOrder: OrderedListMarkerStyle[];
    panelOrder: PanelId[];
    pandocExport?: PandocExportSettings;
}

/** Persisted settings accepted while migrating from the former inverted flag. */
export type StoredPandocExtendedMarkdownSettings =
    Partial<PandocExtendedMarkdownSettings> & {
        enforcePandocListSpacing?: boolean;
    };

export const DEFAULT_SETTINGS: PandocExtendedMarkdownSettings = {
    ...SWITCH_DEFAULTS,
    unorderedListMarkerOrder: [...DEFAULT_UNORDERED_LIST_MARKER_ORDER],
    orderedListMarkerOrder: [...DEFAULT_ORDERED_LIST_MARKER_ORDER],
    panelOrder: normalizePanelOrder(),
    pandocExport: normalizePandocExportSettings()
};

export function isSyntaxFeatureEnabled(settings: Partial<SettingSwitches>, key: SettingSwitch): boolean {
    return settings[key] ?? SWITCH_DEFAULTS[key];
}

/** Get all switches, also those which the settings lack. */
export function readSwitches(settings: Partial<SettingSwitches>): SettingSwitches {
    const switches: SettingSwitches = { ...SWITCH_DEFAULTS };
    (Object.keys(switches) as SettingSwitch[]).forEach(key => {
        switches[key] = isSyntaxFeatureEnabled(settings, key);
    });
    return switches;
}

export function isCustomLabelListsEnabled(settings: Partial<SettingSwitches>): boolean {
    return isSyntaxFeatureEnabled(settings, 'enableCustomLabelLists');
}

export function isFencedDivExtrasEnabled(settings: Partial<SettingSwitches>): boolean {
    return isSyntaxFeatureEnabled(settings, 'enableFencedDivs') &&
        isSyntaxFeatureEnabled(settings, 'enableFencedDivExtras');
}

/** Get the panels in their order, without those whose syntax is turned off. */
export function getEnabledPanels(settings: PandocExtendedMarkdownSettings): PanelInfo[] {
    return settings.panelOrder.flatMap(id => PANELS.filter(panel => panel.id === id))
        .filter(({ feature }) => !feature || isSyntaxFeatureEnabled(settings, feature));
}

/** Complete saved settings, and leave out those which are not known. */
export function normalizeSettings(
    settings: StoredPandocExtendedMarkdownSettings = {}
): PandocExtendedMarkdownSettings {
    return {
        ...readSwitches({
            ...settings,
            enableListsWithoutPrecedingBlankline: settings.enableListsWithoutPrecedingBlankline ??
                invertLegacyListSpacingSetting(settings.enforcePandocListSpacing)
        }),
        unorderedListMarkerOrder: normalizeUnorderedListMarkerOrder(settings.unorderedListMarkerOrder),
        orderedListMarkerOrder: normalizeOrderedListMarkerOrder(settings.orderedListMarkerOrder),
        panelOrder: normalizePanelOrder(settings.panelOrder),
        pandocExport: normalizePandocExportSettings(settings.pandocExport)
    };
}

function invertLegacyListSpacingSetting(value: boolean | undefined): boolean | undefined {
    return value === undefined ? undefined : !value;
}
