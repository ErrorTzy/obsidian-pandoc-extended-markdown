// External libraries
import { HoverLinkSource, ItemView, MarkdownView, WorkspaceLeaf } from 'obsidian';

// Types
import type { PandocExtendedMarkdownPlugin } from '../../core/main';
import type { PanelId, PanelInfo } from '../../shared/types/panelTypes';
import type { BasePanelModule } from './modules/BasePanelModule';

// Constants
import { CSS_CLASSES, ICONS, UI_CONSTANTS } from '../../core/constants';

// Utils
import { getEnabledPanels } from '../../shared/types/settingsTypes';
import { handleError } from '../../shared/utils/errorHandler';

// Internal modules
import { CustomLabelPanelModule } from './modules/CustomLabelPanelModule';
import { DefinitionListPanelModule } from './modules/DefinitionListPanelModule';
import { ExampleListPanelModule } from './modules/ExampleListPanelModule';
import { FencedDivPanelModule } from './modules/FencedDivPanelModule';
import { FootnotePanelModule } from './modules/FootnotePanelModule';

export const VIEW_TYPE_LIST_PANEL = 'list-panel-view';

const PANEL_MODULES: Record<
    PanelId, new (plugin: PandocExtendedMarkdownPlugin, title: string) => BasePanelModule
> = {
    'custom-labels': CustomLabelPanelModule,
    'example-lists': ExampleListPanelModule,
    'definition-lists': DefinitionListPanelModule,
    'fenced-divs': FencedDivPanelModule,
    'footnotes': FootnotePanelModule
};

interface PanelTab {
    id: PanelId;
    module: BasePanelModule;
    button: HTMLElement;
}

/** The view in the sidebar, which has a tab for each panel and shows one of them. */
export class ListPanelView extends ItemView {
    private tabs: PanelTab[] = [];
    private activeTab: PanelTab | null = null;
    private updateTimer: number | null = null;
    /** The note which the panel shows, also while the panel itself or another view is active. */
    private noteView: MarkdownView | null = null;
    private readonly hoverLinkSource: HoverLinkSource = { display: 'List panel', defaultMod: true };

    constructor(leaf: WorkspaceLeaf, private readonly plugin: PandocExtendedMarkdownPlugin) {
        super(leaf);
    }

    getViewType(): string {
        return VIEW_TYPE_LIST_PANEL;
    }

    getDisplayText(): string {
        return 'List panel';
    }

    getIcon(): string {
        return ICONS.LIST_PANEL_ID;
    }

    onOpen(): Promise<void> {
        if (!this.plugin.settings.enableListPanel) {
            this.leaf.detach();
            return Promise.resolve();
        }
        this.renderPanels();

        const { workspace } = this.app;
        const scheduleUpdate = (): void => this.scheduleUpdate();
        this.registerEvent(workspace.on('active-leaf-change', scheduleUpdate));
        this.registerEvent(workspace.on('editor-change', scheduleUpdate));
        this.registerEvent(workspace.on('file-open', scheduleUpdate));
        this.registerEvent(workspace.on('layout-change', scheduleUpdate));
        this.plugin.registerHoverLinkSource(VIEW_TYPE_LIST_PANEL, this.hoverLinkSource);
        return Promise.resolve();
    }

    onClose(): Promise<void> {
        this.cancelUpdate();
        this.activeTab?.module.onDeactivate();
        this.contentEl.empty();
        return Promise.resolve();
    }

    /** Show the panels which the settings allow, and keep the active one if it is among them. */
    refreshPanels(): void {
        const activeId = this.activeTab?.id;
        this.activeTab?.module.onDeactivate();
        this.activeTab = null;
        this.renderPanels(activeId);
    }

    private renderPanels(activeId?: PanelId): void {
        this.contentEl.empty();
        const container = this.contentEl.createDiv({ cls: CSS_CLASSES.LIST_PANEL_VIEW_CONTAINER });
        const tabList = container.createDiv({
            cls: CSS_CLASSES.LIST_PANEL_ICON_ROW,
            attr: { role: 'tablist', 'aria-label': 'Structured content panels' }
        });
        container.createEl('hr', { cls: CSS_CLASSES.LIST_PANEL_SEPARATOR });
        const tabPanel = container.createDiv({
            cls: CSS_CLASSES.LIST_PANEL_CONTENT_CONTAINER,
            attr: { role: 'tabpanel' }
        });

        this.tabs = getEnabledPanels(this.plugin.settings)
            .map(panel => this.createTab(panel, tabList, tabPanel));
        const activeTab = this.tabs.find(({ id }) => id === activeId) ?? this.tabs[0];
        if (activeTab) {
            this.switchToTab(activeTab, tabPanel);
        }
    }

    private createTab(panel: PanelInfo, tabList: HTMLElement, tabPanel: HTMLElement): PanelTab {
        const { id, displayName, marker, className } = panel;
        const button = tabList.createEl('button', {
            cls: CSS_CLASSES.LIST_PANEL_ICON_BUTTON,
            attr: {
                id: `pem-panel-tab-${id}`,
                type: 'button',
                role: 'tab',
                tabindex: '-1',
                'aria-label': displayName,
                'aria-selected': 'false',
                'aria-controls': getTabPanelId(id),
                'data-panel-id': id
            }
        });
        button.createDiv({ cls: CSS_CLASSES.LIST_PANEL_ICON_CONTAINER })
            .createSpan({ cls: `${CSS_CLASSES.LIST_PANEL_ICON} ${className}`, text: marker });

        const tab = { id, button, module: new PANEL_MODULES[id](this.plugin, displayName) };
        button.addEventListener('click', () => this.switchToTab(tab, tabPanel));
        button.addEventListener('keydown', event => {
            const target = this.getTabForKey(event.key, tab);
            if (target) {
                event.preventDefault();
                this.switchToTab(target, tabPanel);
                target.button.focus();
            }
        });
        return tab;
    }

    private switchToTab(tab: PanelTab, tabPanel: HTMLElement): void {
        if (this.activeTab === tab) {
            return;
        }
        this.activeTab?.module.onDeactivate();
        this.activeTab = tab;
        this.tabs.forEach(({ button }) => {
            const isActive = button === tab.button;
            button.classList.toggle(CSS_CLASSES.LIST_PANEL_ICON_ACTIVE, isActive);
            button.setAttribute('aria-selected', String(isActive));
            button.setAttribute('tabindex', isActive ? '0' : '-1');
        });
        tabPanel.empty();
        tabPanel.id = getTabPanelId(tab.id);
        tabPanel.setAttribute('aria-labelledby', tab.button.id);
        tab.module.onActivate(tabPanel, this.findNoteView());
    }

    private getTabForKey(key: string, tab: PanelTab): PanelTab | undefined {
        const { tabs } = this;
        const index = tabs.indexOf(tab);
        switch (key) {
            case 'ArrowRight': return tabs[(index + 1) % tabs.length];
            case 'ArrowLeft': return tabs[(index - 1 + tabs.length) % tabs.length];
            case 'Home': return tabs[0];
            case 'End': return tabs[tabs.length - 1];
            default: return undefined;
        }
    }

    private scheduleUpdate(): void {
        this.cancelUpdate();
        this.updateTimer = window.setTimeout(() => {
            try {
                this.activeTab?.module.onUpdate(this.findNoteView());
            } catch (error) {
                handleError(error, 'Update list panel');
            }
        }, UI_CONSTANTS.UPDATE_DEBOUNCE_MS);
    }

    private cancelUpdate(): void {
        if (this.updateTimer !== null) {
            window.clearTimeout(this.updateTimer);
            this.updateTimer = null;
        }
    }

    private findNoteView(): MarkdownView | null {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view?.file) {
            this.noteView = view;
        }
        return this.noteView;
    }
}

function getTabPanelId(id: PanelId): string {
    return `pem-panel-tabpanel-${id}`;
}
