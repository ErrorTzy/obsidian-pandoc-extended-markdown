// External libraries
import { App, Plugin, PluginSettingTab, Setting } from 'obsidian';

// Types
import {
    PandocExtendedMarkdownSettings,
    DEFAULT_SETTINGS,
    normalizeSettings,
    isCustomLabelListsEnabled,
    isFencedDivExtrasEnabled,
    isSyntaxFeatureEnabled,
    StoredPandocExtendedMarkdownSettings,
    SyntaxFeatureSettingKey
} from '../shared/types/settingsTypes';
import { OrderedListMarkerStyle } from '../shared/types/orderedListTypes';
import { UnorderedListMarker } from '../shared/types/unorderedListTypes';
import type { ListPanelView } from '../views/panels/ListPanelView';

// Constants
import { PANEL_SETTINGS, SETTINGS_UI } from './constants';

// Internal modules
import { VIEW_TYPE_LIST_PANEL } from '../views/panels/ListPanelView';
import { OrderedListOrderControl } from './settingsOrderedListOrder';
import { UnorderedListOrderControl } from './settingsUnorderedListOrder';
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

interface PanelOrderButtons {
    moveUp: HTMLButtonElement;
    moveDown: HTMLButtonElement;
    moveTop: HTMLButtonElement;
    moveBottom: HTMLButtonElement;
    reset: HTMLButtonElement;
}

export class PandocExtendedMarkdownSettingTab extends PluginSettingTab {
    plugin: Plugin & {
        settings: PandocExtendedMarkdownSettings;
        saveSettings: () => Promise<void>;
        updateListPanelAvailability: () => void;
    };
    private selectedPanelId?: string;
    private selectedUnorderedListMarkerId?: UnorderedListMarker;
    private selectedOrderedListStyleId?: OrderedListMarkerStyle;

    constructor(app: App, plugin: Plugin & {
        settings: PandocExtendedMarkdownSettings;
        saveSettings: () => Promise<void>;
        updateListPanelAvailability: () => void;
    }) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        this.plugin.settings = normalizeSettings(this.plugin.settings);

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
        new Setting(containerEl)
            .setName(SETTINGS_UI.SYNTAX_FEATURES.NAME)
            .setDesc(SETTINGS_UI.SYNTAX_FEATURES.DESCRIPTION)
            .setHeading();

        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.HASH_AUTO_NUMBER.NAME,
            SETTINGS_UI.HASH_AUTO_NUMBER.DESCRIPTION,
            'enableHashAutoNumber'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.FANCY_LISTS.NAME,
            SETTINGS_UI.FANCY_LISTS.DESCRIPTION,
            'enableFancyLists'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.EXAMPLE_LISTS.NAME,
            SETTINGS_UI.EXAMPLE_LISTS.DESCRIPTION,
            'enableExampleLists'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.DEFINITION_LISTS.NAME,
            SETTINGS_UI.DEFINITION_LISTS.DESCRIPTION,
            'enableDefinitionLists'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.FENCED_DIVS.NAME,
            SETTINGS_UI.FENCED_DIVS.DESCRIPTION,
            'enableFencedDivs'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.UNORDERED_LIST_MARKER_STYLES.NAME,
            SETTINGS_UI.UNORDERED_LIST_MARKER_STYLES.DESCRIPTION,
            'enableUnorderedListMarkerStyles'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.SUPERSCRIPT.NAME,
            SETTINGS_UI.SUPERSCRIPT.DESCRIPTION,
            'enableSuperscript'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.SUBSCRIPT.NAME,
            SETTINGS_UI.SUBSCRIPT.DESCRIPTION,
            'enableSubscript'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.UNDERLINE.NAME,
            SETTINGS_UI.UNDERLINE.DESCRIPTION,
            'enableUnderline'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.SMALL_CAPS.NAME,
            SETTINGS_UI.SMALL_CAPS.DESCRIPTION,
            'enableSmallCaps'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.SMART_DASHES.NAME,
            SETTINGS_UI.SMART_DASHES.DESCRIPTION,
            'enableSmartDashes'
        );
        this.renderTableSettings(containerEl);
    }

    private renderTableSettings(containerEl: HTMLElement): void {
        const features = [
            [SETTINGS_UI.PIPE_TABLES, 'enablePipeTables'],
            [SETTINGS_UI.SIMPLE_TABLES, 'enableSimpleTables'],
            [SETTINGS_UI.MULTILINE_TABLES, 'enableMultilineTables'],
            [SETTINGS_UI.GRID_TABLES, 'enableGridTables'],
            [SETTINGS_UI.TABLE_CAPTIONS, 'enableTableCaptions'],
            [SETTINGS_UI.TABLE_ATTRIBUTES, 'enableTableAttributes']
        ] as const;
        features.forEach(([text, key]) =>
            this.createFeatureToggle(containerEl, text.NAME, text.DESCRIPTION, key)
        );
    }

    private renderNonNativeSyntaxSettings(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName(SETTINGS_UI.NON_NATIVE_SYNTAX.NAME)
            .setDesc(SETTINGS_UI.NON_NATIVE_SYNTAX.DESCRIPTION)
            .setHeading();

        this.renderPandocListSpacingSetting(containerEl);
        this.renderReadableFencedDivSyntaxSetting(containerEl);

        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.FENCED_DIV_EXTRAS.NAME,
            SETTINGS_UI.FENCED_DIV_EXTRAS.DESCRIPTION,
            'enableFencedDivExtras'
        );

        new Setting(containerEl)
            .setName(SETTINGS_UI.CUSTOM_LABEL.NAME)
            .setDesc(SETTINGS_UI.CUSTOM_LABEL.DESCRIPTION)
            .addToggle(toggle => toggle
                .setValue(isSyntaxFeatureEnabled(this.plugin.settings, 'enableCustomLabelLists'))
                .onChange(async (value) => {
                    this.plugin.settings.enableCustomLabelLists = value;
                    await this.plugin.saveSettings();
                    this.app.workspace.updateOptions();
                    this.refreshListPanels();
                    this.refreshPanelOrderList();
                }));
    }

    private renderPandocListSpacingSetting(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName(SETTINGS_UI.PANDOC_LIST_SPACING.NAME)
            .setDesc(SETTINGS_UI.PANDOC_LIST_SPACING.DESCRIPTION)
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.enableListsWithoutPrecedingBlankline)
                .onChange(async (value) => {
                    this.plugin.settings.enableListsWithoutPrecedingBlankline = value;
                    await this.plugin.saveSettings();
                    this.refreshMarkdownRendering();
                    this.refreshListPanels();
                    this.refreshPanelOrderList();
                }));
    }

    private refreshMarkdownRendering(): void {
        this.app.workspace.updateOptions();
        this.app.workspace.getLeavesOfType('markdown').forEach(leaf => {
            const view = leaf.view as typeof leaf.view & {
                previewMode?: { rerender?: (full: boolean) => void };
            };
            view.previewMode?.rerender?.(true);
        });
    }

    private renderReadableFencedDivSyntaxSetting(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName(SETTINGS_UI.READABLE_FENCED_DIV_SYNTAX.NAME)
            .setDesc(SETTINGS_UI.READABLE_FENCED_DIV_SYNTAX.DESCRIPTION)
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.enableReadableFencedDivSyntax)
                .onChange(async (value) => {
                    this.plugin.settings.enableReadableFencedDivSyntax = value;
                    await this.plugin.saveSettings();
                    this.app.workspace.updateOptions();
                    this.refreshListPanels();
                    this.refreshPanelOrderList();
                }));
    }

    private renderListAutocompletionSettings(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName(SETTINGS_UI.LIST_AUTOCOMPLETION.NAME)
            .setDesc(SETTINGS_UI.LIST_AUTOCOMPLETION.DESCRIPTION)
            .setHeading();

        new Setting(containerEl)
            .setName(SETTINGS_UI.AUTO_RENUMBER.NAME)
            .setDesc(SETTINGS_UI.AUTO_RENUMBER.DESCRIPTION)
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.autoRenumberLists)
                .onChange(async (value) => {
                    this.plugin.settings.autoRenumberLists = value;
                    await this.plugin.saveSettings();
                }));

        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.UNORDERED_LIST_MARKER_CYCLING.NAME,
            SETTINGS_UI.UNORDERED_LIST_MARKER_CYCLING.DESCRIPTION,
            'enableUnorderedListMarkerCycling'
        );
        this.createFeatureToggle(
            containerEl,
            SETTINGS_UI.ORDERED_LIST_MARKER_CYCLING.NAME,
            SETTINGS_UI.ORDERED_LIST_MARKER_CYCLING.DESCRIPTION,
            'enableOrderedListMarkerCycling'
        );

        this.renderUnorderedListMarkerOrderSettings(containerEl);
        this.renderOrderedListMarkerOrderSettings(containerEl);
    }

    private renderPanelFeatureSettings(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName(SETTINGS_UI.PANEL_FEATURES.NAME)
            .setDesc(SETTINGS_UI.PANEL_FEATURES.DESCRIPTION)
            .setHeading();

        new Setting(containerEl)
            .setName(SETTINGS_UI.LIST_PANEL.NAME)
            .setDesc(SETTINGS_UI.LIST_PANEL.DESCRIPTION)
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.enableListPanel)
                .onChange(async (value) => {
                    this.plugin.settings.enableListPanel = value;
                    await this.plugin.saveSettings();
                    this.plugin.updateListPanelAvailability();
                }));

        this.renderPanelOrderSettings(containerEl);
    }

    private renderUnorderedListMarkerOrderSettings(containerEl: HTMLElement): void {
        new UnorderedListOrderControl({
            containerEl,
            settings: this.plugin.settings,
            saveSettings: () => this.plugin.saveSettings(),
            selectedMarkerId: this.selectedUnorderedListMarkerId,
            setSelectedMarkerId: (markerId) => {
                this.selectedUnorderedListMarkerId = markerId;
            }
        }).render();
    }

    private renderOrderedListMarkerOrderSettings(containerEl: HTMLElement): void {
        new OrderedListOrderControl({
            containerEl,
            settings: this.plugin.settings,
            saveSettings: () => this.plugin.saveSettings(),
            selectedStyleId: this.selectedOrderedListStyleId,
            setSelectedStyleId: (styleId) => {
                this.selectedOrderedListStyleId = styleId;
            }
        }).render();
    }

    private createFeatureToggle(
        containerEl: HTMLElement,
        name: string,
        description: string,
        settingKey: SyntaxFeatureSettingKey
    ): void {
        new Setting(containerEl)
            .setName(name)
            .setDesc(description)
            .addToggle(toggle => toggle
                .setValue(isSyntaxFeatureEnabled(this.plugin.settings, settingKey))
                .onChange(async (value) => {
                    this.plugin.settings[settingKey] = value;
                    await this.plugin.saveSettings();
                    this.refreshMarkdownRendering();
                    this.refreshListPanels();
                    this.refreshPanelOrderList();
                }));
    }

    private renderPanelOrderSettings(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName(PANEL_SETTINGS.UI_TEXT.PANEL_ORDER_HEADING)
            .setHeading();

        const panelOrderSetting = new Setting(containerEl)
            .setDesc(PANEL_SETTINGS.UI_TEXT.PANEL_ORDER_DESC);
        
        // Make the description column narrower
        const infoEl = panelOrderSetting.infoEl;
        if (infoEl) {
            infoEl.addClass('pem-panel-order-info');
        }

        // Create flex container for list and buttons
        const flexContainer = panelOrderSetting.controlEl.createDiv({
            cls: 'pem-panel-order-container pem-list-panel-order-container'
        });

        // Create container for the list (left side)
        const listEl = flexContainer.createDiv({
            cls: 'pem-panel-order-list pem-list-panel-order-list'
        });
        listEl.setAttribute('role', 'listbox');
        listEl.tabIndex = 0;

        // Ensure panel order is up to date
        this.syncPanelOrder();

        // Render panel list
        this.renderPanelList(listEl);

        // Create buttons
        const buttons = this.createPanelOrderButtons(flexContainer);

        // Setup button states and event handlers
        this.updateButtonStates(buttons);
        this.setupPanelOrderEventHandlers(listEl, buttons);
    }

    private syncPanelOrder(): void {
        const currentOrder = [...this.plugin.settings.panelOrder];
        for (const panel of PANEL_SETTINGS.AVAILABLE_PANELS) {
            if (!currentOrder.includes(panel.id)) {
                currentOrder.push(panel.id);
            }
        }
        // Remove panels that no longer exist
        this.plugin.settings.panelOrder = currentOrder.filter(id => 
            PANEL_SETTINGS.AVAILABLE_PANELS.some(panel => panel.id === id)
        );
    }

    private renderPanelList(listEl: HTMLElement): void {
        for (const panelId of this.plugin.settings.panelOrder) {
            const panelInfo = PANEL_SETTINGS.AVAILABLE_PANELS.find(p => p.id === panelId);
            if (!panelInfo) continue;

            if (!this.isPanelVisible(panelId)) {
                continue;
            }

            const itemEl = listEl.createDiv({
                cls: 'pem-panel-order-item'
            });
            itemEl.setAttribute('role', 'option');
            itemEl.dataset.id = panelId;
            itemEl.tabIndex = 0;

            // Add icon
            const iconContainer = itemEl.createDiv({
                cls: 'pem-panel-order-icon'
            });
            const parser = new DOMParser();
            const svgDoc = parser.parseFromString(panelInfo.icon, 'image/svg+xml');
            const svgElement = svgDoc.documentElement;
            if (svgElement && svgElement.nodeName === 'svg') {
                const clonedSvg = svgElement.cloneNode(true) as SVGElement;
                clonedSvg.setAttribute('width', '20');
                clonedSvg.setAttribute('height', '20');
                iconContainer.appendChild(clonedSvg);
            }

            // Add text
            itemEl.createSpan({ text: panelInfo.displayName });

            // Visual selection
            if (panelId === this.selectedPanelId) {
                itemEl.classList.add('is-selected');
                itemEl.setAttribute('aria-selected', 'true');
            } else {
                itemEl.setAttribute('aria-selected', 'false');
            }

            // Click selects the item
            itemEl.addEventListener('click', () => {
                this.selectedPanelId = panelId;
                this.display();
            });

            // Keyboard: Enter / Space selects
            itemEl.addEventListener('keydown', (evt) => {
                if (evt.key === 'Enter' || evt.key === ' ') {
                    evt.preventDefault();
                    this.selectedPanelId = panelId;
                    this.display();
                }
            });
        }
    }

    private createPanelOrderButtons(container: HTMLElement): PanelOrderButtons {
        const btnWrap = container.createDiv({
            cls: 'pem-panel-order-buttons'
        });

        const btnMoveUp = btnWrap.createEl('button', { 
            text: PANEL_SETTINGS.UI_TEXT.BTN_MOVE_UP,
            cls: 'pem-panel-order-button'
        });
        const btnMoveDown = btnWrap.createEl('button', { 
            text: PANEL_SETTINGS.UI_TEXT.BTN_MOVE_DOWN,
            cls: 'pem-panel-order-button'
        });
        const btnTop = btnWrap.createEl('button', { 
            text: PANEL_SETTINGS.UI_TEXT.BTN_MOVE_TOP,
            cls: 'pem-panel-order-button'
        });
        const btnBottom = btnWrap.createEl('button', { 
            text: PANEL_SETTINGS.UI_TEXT.BTN_MOVE_BOTTOM,
            cls: 'pem-panel-order-button'
        });
        const btnReset = btnWrap.createEl('button', { 
            text: PANEL_SETTINGS.UI_TEXT.BTN_RESTORE_DEFAULT,
            cls: 'pem-panel-order-button'
        });

        return {
            moveUp: btnMoveUp,
            moveDown: btnMoveDown,
            moveTop: btnTop,
            moveBottom: btnBottom,
            reset: btnReset
        };
    }

    private getPanelOrderButtons(container: HTMLElement): PanelOrderButtons | null {
        const buttons = Array.from(
            container.querySelectorAll<HTMLButtonElement>('.pem-panel-order-buttons button')
        );

        if (buttons.length < 5) {
            return null;
        }

        return {
            moveUp: buttons[0],
            moveDown: buttons[1],
            moveTop: buttons[2],
            moveBottom: buttons[3],
            reset: buttons[4]
        };
    }

    private refreshPanelOrderList(): void {
        const listEl = this.containerEl.querySelector<HTMLElement>('.pem-list-panel-order-list');
        const container = this.containerEl.querySelector<HTMLElement>('.pem-list-panel-order-container');
        if (!listEl || !container) {
            return;
        }

        if (this.selectedPanelId && !this.isPanelVisible(this.selectedPanelId)) {
            this.selectedPanelId = undefined;
        }

        this.syncPanelOrder();
        listEl.empty();
        this.renderPanelList(listEl);

        const buttons = this.getPanelOrderButtons(container);
        if (buttons) {
            this.updateButtonStates(buttons);
        }
    }

    private updateButtonStates(buttons: PanelOrderButtons): void {
        const visiblePanels = this.getVisiblePanels();
        const idx = this.getCurrentPanelIndex();
        
        buttons.moveUp.disabled = idx <= 0;
        buttons.moveDown.disabled = idx < 0 || idx >= visiblePanels.length - 1;
        buttons.moveTop.disabled = idx <= 0;
        buttons.moveBottom.disabled = idx < 0 || idx >= visiblePanels.length - 1;
    }

    private setupPanelOrderEventHandlers(listEl: HTMLElement, buttons: PanelOrderButtons): void {
        // Move up
        buttons.moveUp.addEventListener('click', () => {
            void this.movePanelUp();
        });

        // Move down
        buttons.moveDown.addEventListener('click', () => {
            void this.movePanelDown();
        });

        // Move to top
        buttons.moveTop.addEventListener('click', () => {
            void this.movePanelToTop();
        });

        // Move to bottom
        buttons.moveBottom.addEventListener('click', () => {
            void this.movePanelToBottom();
        });

        // Reset default
        buttons.reset.addEventListener('click', () => {
            void this.resetPanelOrder();
        });

        // Keyboard shortcuts while list is focused
        listEl.addEventListener('keydown', (evt) => {
            if (!this.selectedPanelId) return;
            if (evt.key === 'ArrowUp') {
                evt.preventDefault();
                buttons.moveUp.click();
            } else if (evt.key === 'ArrowDown') {
                evt.preventDefault();
                buttons.moveDown.click();
            }
        });
    }

    private async movePanelUp(): Promise<void> {
        const i = this.plugin.settings.panelOrder.indexOf(this.selectedPanelId!);
        if (i > 0) {
            const arr = this.plugin.settings.panelOrder;
            [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
            await this.plugin.saveSettings();
            this.refreshListPanels();
            this.display();
        }
    }

    private async movePanelDown(): Promise<void> {
        const i = this.plugin.settings.panelOrder.indexOf(this.selectedPanelId!);
        const arr = this.plugin.settings.panelOrder;
        if (i >= 0 && i < arr.length - 1) {
            [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
            await this.plugin.saveSettings();
            this.refreshListPanels();
            this.display();
        }
    }

    private async movePanelToTop(): Promise<void> {
        const i = this.plugin.settings.panelOrder.indexOf(this.selectedPanelId!);
        if (i > 0) {
            const arr = this.plugin.settings.panelOrder;
            const [item] = arr.splice(i, 1);
            arr.unshift(item);
            await this.plugin.saveSettings();
            this.refreshListPanels();
            this.display();
        }
    }

    private async movePanelToBottom(): Promise<void> {
        const i = this.plugin.settings.panelOrder.indexOf(this.selectedPanelId!);
        const arr = this.plugin.settings.panelOrder;
        if (i >= 0 && i < arr.length - 1) {
            const [item] = arr.splice(i, 1);
            arr.push(item);
            await this.plugin.saveSettings();
            this.refreshListPanels();
            this.display();
        }
    }

    private async resetPanelOrder(): Promise<void> {
        this.plugin.settings.panelOrder = [...DEFAULT_SETTINGS.panelOrder];
        await this.plugin.saveSettings();
        this.selectedPanelId = undefined;
        this.refreshListPanels();
        this.display();
    }

    private getVisiblePanels(): string[] {
        return this.plugin.settings.panelOrder.filter(id => {
            if (!this.isPanelVisible(id)) return false;
            return PANEL_SETTINGS.AVAILABLE_PANELS.some(panel => panel.id === id);
        });
    }

    private isPanelVisible(panelId: string): boolean {
        if (panelId === 'custom-labels') {
            return isCustomLabelListsEnabled(this.plugin.settings);
        }

        if (panelId === 'example-lists') {
            return isSyntaxFeatureEnabled(this.plugin.settings, 'enableExampleLists');
        }

        if (panelId === 'definition-lists') {
            return isSyntaxFeatureEnabled(this.plugin.settings, 'enableDefinitionLists');
        }

        if (panelId === 'fenced-divs') {
            return isSyntaxFeatureEnabled(this.plugin.settings, 'enableFencedDivs');
        }

        return true;
    }

    private getCurrentPanelIndex(): number {
        if (!this.selectedPanelId) return -1;
        const visiblePanels = this.getVisiblePanels();
        return visiblePanels.indexOf(this.selectedPanelId);
    }

    private refreshListPanels(): void {
        const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_LIST_PANEL);
        for (const leaf of leaves) {
            const view = leaf.view as ListPanelView;
            if (view && view.refreshPanels) {
                view.refreshPanels();
            }
        }
    }
}
