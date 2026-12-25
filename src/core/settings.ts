// External libraries
import { App, PluginSettingTab, Setting } from 'obsidian';

// Types
import {
    PandocExtendedMarkdownSettings,
    DEFAULT_SETTINGS,
    normalizeSettings,
    getEnabledPanels,
    isCustomLabelListsEnabled,
    isFencedDivExtrasEnabled,
    isSyntaxFeatureEnabled,
    StoredPandocExtendedMarkdownSettings,
    SyntaxFeatureSettingKey
} from '../shared/types/settingsTypes';
import type { PanelId } from '../shared/types/panelTypes';
import type { PandocExtendedMarkdownPlugin } from './main';

// Constants
import { SETTINGS_UI } from './constants';
import { ORDERED_LIST_MARKER_STYLES } from '../shared/types/orderedListTypes';
import { UNORDERED_LIST_MARKERS } from '../shared/types/unorderedListTypes';

// Internal modules
import { OrderList, OrderListOptions } from './settingsOrderList';
import { renderPandocExportSettingsSection } from '../pandoc/gui/obsidian/settings/pandocExportSettingsSection';
import { createObsidianPandocOsDependencies } from '../pandoc/obsidianDependencies';

export type {
    PandocExtendedMarkdownSettings,
    StoredPandocExtendedMarkdownSettings
};
export {
    DEFAULT_SETTINGS,
    normalizeSettings,
    isCustomLabelListsEnabled,
    isFencedDivExtrasEnabled,
    isSyntaxFeatureEnabled
};

interface SettingText {
    readonly NAME: string;
    readonly DESCRIPTION: string;
}

type ToggleKey = SyntaxFeatureSettingKey |
    'enableListsWithoutPrecedingBlankline' |
    'enableReadableFencedDivSyntax' |
    'autoRenumberLists' |
    'enableListPanel';

export class PandocExtendedMarkdownSettingTab extends PluginSettingTab {
    private panelOrderList: OrderList<PanelId> | null = null;

    constructor(app: App, private readonly plugin: PandocExtendedMarkdownPlugin) {
        super(app, plugin);
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        this.renderSyntaxFeatureSettings(containerEl);
        this.renderNonNativeSyntaxSettings(containerEl);
        this.renderListAutocompletionSettings(containerEl);
        this.renderPanelFeatureSettings(containerEl);
        renderPandocExportSettingsSection(
            this.plugin,
            containerEl,
            createObsidianPandocOsDependencies().gui
        );
    }

    private renderSyntaxFeatureSettings(containerEl: HTMLElement): void {
        this.addHeading(containerEl, SETTINGS_UI.SYNTAX_FEATURES);
        this.addToggle(containerEl, SETTINGS_UI.HASH_AUTO_NUMBER, 'enableHashAutoNumber');
        this.addToggle(containerEl, SETTINGS_UI.FANCY_LISTS, 'enableFancyLists');
        this.addToggle(containerEl, SETTINGS_UI.EXAMPLE_LISTS, 'enableExampleLists');
        this.addToggle(containerEl, SETTINGS_UI.DEFINITION_LISTS, 'enableDefinitionLists');
        this.addToggle(containerEl, SETTINGS_UI.FENCED_DIVS, 'enableFencedDivs');
        this.addToggle(
            containerEl, SETTINGS_UI.UNORDERED_LIST_MARKER_STYLES, 'enableUnorderedListMarkerStyles');
        this.addToggle(containerEl, SETTINGS_UI.SUPERSCRIPT, 'enableSuperscript');
        this.addToggle(containerEl, SETTINGS_UI.SUBSCRIPT, 'enableSubscript');
        this.addToggle(containerEl, SETTINGS_UI.UNDERLINE, 'enableUnderline');
        this.addToggle(containerEl, SETTINGS_UI.SMALL_CAPS, 'enableSmallCaps');
        this.addToggle(containerEl, SETTINGS_UI.SMART_DASHES, 'enableSmartDashes');
        this.addToggle(containerEl, SETTINGS_UI.PIPE_TABLES, 'enablePipeTables');
        this.addToggle(containerEl, SETTINGS_UI.SIMPLE_TABLES, 'enableSimpleTables');
        this.addToggle(containerEl, SETTINGS_UI.MULTILINE_TABLES, 'enableMultilineTables');
        this.addToggle(containerEl, SETTINGS_UI.GRID_TABLES, 'enableGridTables');
        this.addToggle(containerEl, SETTINGS_UI.TABLE_CAPTIONS, 'enableTableCaptions');
        this.addToggle(containerEl, SETTINGS_UI.TABLE_ATTRIBUTES, 'enableTableAttributes');
    }

    private renderNonNativeSyntaxSettings(containerEl: HTMLElement): void {
        this.addHeading(containerEl, SETTINGS_UI.NON_NATIVE_SYNTAX);
        this.addToggle(
            containerEl, SETTINGS_UI.PANDOC_LIST_SPACING, 'enableListsWithoutPrecedingBlankline');
        this.addToggle(
            containerEl, SETTINGS_UI.READABLE_FENCED_DIV_SYNTAX, 'enableReadableFencedDivSyntax');
        this.addToggle(containerEl, SETTINGS_UI.FENCED_DIV_EXTRAS, 'enableFencedDivExtras');
        this.addToggle(containerEl, SETTINGS_UI.CUSTOM_LABEL, 'enableCustomLabelLists');
    }

    private renderListAutocompletionSettings(containerEl: HTMLElement): void {
        // These only change what the next edit does.
        const refresh = (): void => undefined;
        this.addHeading(containerEl, SETTINGS_UI.LIST_AUTOCOMPLETION);
        this.addToggle(containerEl, SETTINGS_UI.AUTO_RENUMBER, 'autoRenumberLists', refresh);
        this.addToggle(
            containerEl, SETTINGS_UI.UNORDERED_LIST_MARKER_CYCLING, 'enableUnorderedListMarkerCycling', refresh);
        this.addToggle(
            containerEl, SETTINGS_UI.ORDERED_LIST_MARKER_CYCLING, 'enableOrderedListMarkerCycling', refresh);

        this.renderUnorderedListMarkerOrder(containerEl);
        this.renderOrderedListMarkerOrder(containerEl);
    }

    private renderPanelFeatureSettings(containerEl: HTMLElement): void {
        this.addHeading(containerEl, SETTINGS_UI.PANEL_FEATURES);
        this.addToggle(containerEl, SETTINGS_UI.LIST_PANEL, 'enableListPanel',
            () => this.plugin.updateListPanelAvailability());
        this.renderPanelOrder(containerEl);
    }

    private addHeading(containerEl: HTMLElement, { NAME, DESCRIPTION }: SettingText): void {
        new Setting(containerEl)
            .setName(NAME)
            .setDesc(DESCRIPTION)
            .setHeading();
    }

    /** @param refresh Shows the new value, which concerns everything for switches of syntax */
    private addToggle(
        containerEl: HTMLElement,
        { NAME, DESCRIPTION }: SettingText,
        key: ToggleKey,
        refresh = () => this.refreshSyntax()
    ): void {
        new Setting(containerEl)
            .setName(NAME)
            .setDesc(DESCRIPTION)
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings[key] ?? false)
                .onChange(async (value) => {
                    this.plugin.settings[key] = value;
                    await this.plugin.saveSettings();
                    refresh();
                }));
    }

    private refreshSyntax(): void {
        this.app.workspace.updateOptions();
        // Obsidian only does this for editors.
        this.app.workspace.getLeavesOfType('markdown').forEach(leaf => {
            const view = leaf.view as typeof leaf.view & {
                previewMode?: { rerender?: (full: boolean) => void };
            };
            view.previewMode?.rerender?.(true);
        });
        this.plugin.refreshListPanels();
        this.panelOrderList?.refresh();
    }

    private renderUnorderedListMarkerOrder(containerEl: HTMLElement): void {
        this.addOrderList(containerEl, SETTINGS_UI.UNORDERED_LIST_MARKER_ORDER, {
            name: 'unordered-list',
            getItems: () => this.plugin.settings.unorderedListMarkerOrder
                .flatMap(id => UNORDERED_LIST_MARKERS.filter(marker => marker.id === id)),
            getOrder: () => this.plugin.settings.unorderedListMarkerOrder,
            saveOrder: order => {
                this.plugin.settings.unorderedListMarkerOrder = order;
                return this.plugin.saveSettings();
            },
            defaultOrder: DEFAULT_SETTINGS.unorderedListMarkerOrder
        });
    }

    private renderOrderedListMarkerOrder(containerEl: HTMLElement): void {
        this.addOrderList(containerEl, SETTINGS_UI.ORDERED_LIST_MARKER_ORDER, {
            name: 'ordered-list',
            getItems: () => this.plugin.settings.orderedListMarkerOrder
                .flatMap(id => ORDERED_LIST_MARKER_STYLES.filter(style => style.id === id)),
            getOrder: () => this.plugin.settings.orderedListMarkerOrder,
            saveOrder: order => {
                this.plugin.settings.orderedListMarkerOrder = order;
                return this.plugin.saveSettings();
            },
            defaultOrder: DEFAULT_SETTINGS.orderedListMarkerOrder
        });
    }

    private renderPanelOrder(containerEl: HTMLElement): void {
        this.panelOrderList = this.addOrderList(containerEl, SETTINGS_UI.PANEL_ORDER, {
            name: 'list-panel',
            getItems: () => getEnabledPanels(this.plugin.settings),
            getOrder: () => this.plugin.settings.panelOrder,
            saveOrder: async order => {
                this.plugin.settings.panelOrder = order;
                await this.plugin.saveSettings();
                this.plugin.refreshListPanels();
            },
            defaultOrder: DEFAULT_SETTINGS.panelOrder
        });
    }

    private addOrderList<Id extends string>(
        containerEl: HTMLElement,
        { NAME, DESCRIPTION }: SettingText,
        options: OrderListOptions<Id>
    ): OrderList<Id> {
        new Setting(containerEl)
            .setName(NAME)
            .setHeading();
        return new OrderList(new Setting(containerEl).setDesc(DESCRIPTION), options);
    }
}
