// External libraries
import { Plugin, Notice, Editor, MarkdownView, TFile, WorkspaceLeaf, addIcon, Component } from 'obsidian';
import { Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';

// Types
import {
    PandocExtendedMarkdownSettings,
    StoredPandocExtendedMarkdownSettings,
    PandocExtendedMarkdownSettingTab,
    normalizeSettings
} from './settings';
import { createProcessorConfig } from '../shared/types/processorConfig';

// Constants
import { MESSAGES, COMMANDS, UI_CONSTANTS, ICONS } from './constants';

// Internal modules
import { pandocExtendedMarkdownExtension } from '../live-preview/extension';
import { editTableSource } from '../live-preview/tables/tableCellController';
import { styleEditorContent } from '../live-preview/textStyles/renderedContent';
import { refreshLabelPreviews } from '../reading-mode/features/custom-labels/labelPreviews';
import { refreshExamplePreviews } from '../reading-mode/features/example-lists/examplePreviews';
import { refreshFencedDivPreviews } from '../reading-mode/features/fenced-divs/divPreviews';
import { refreshTablePreviews } from '../reading-mode/features/tables/processor';
import { refreshListMarkerPreviews } from '../reading-mode/features/unordered-lists/markerPreviews';
import { processReadingMode } from '../reading-mode/processor';
import { isInternalMarkdownFragment } from '../reading-mode/utils/fragmentRenderer';
import { restoreScrollMethods } from '../reading-mode/utils/movedContentScroll';
import { ExampleReferenceSuggest } from '../editor-extensions/suggestions/exampleReferenceSuggest';
import { CustomLabelReferenceSuggest } from '../editor-extensions/suggestions/customLabelReferenceSuggest';
import { FencedDivReferenceSuggest } from '../editor-extensions/suggestions/fencedDivReferenceSuggest';
import { formatToPandocStandard, checkPandocFormatting } from '../editor-extensions/pandocFormatting';
import { createListAutocompletionKeymap } from '../editor-extensions/listAutocompletion';
import { createListEditFilter } from '../editor-extensions/listAutocompletion/utils/listEdit';
import {
    BOLD_TERM,
    TermStyle,
    toggleTermStyle,
    UNDERLINED_TERM
} from '../shared/textStyles/definitionTermStyles';
import { createTableOptions } from '../shared/utils/tableOptions';
import { pluginStateManager } from './state/pluginStateManager';
import { ListPanelView, VIEW_TYPE_LIST_PANEL } from '../views/panels/ListPanelView';
import { registerPandocExportCommands } from '../pandoc/gui/obsidian/commands/registerPandocCommands';
import { releaseBundledPandocLuaFilters } from '../pandoc/gui/obsidian/workspace/resources';
import { createObsidianPandocOsDependencies } from '../pandoc/obsidianDependencies';

export class PandocExtendedMarkdownPlugin extends Plugin {
    private suggester: ExampleReferenceSuggest;
    private customLabelSuggester: CustomLabelReferenceSuggest;
    private fencedDivSuggester: FencedDivReferenceSuggest;
    private listPanelRibbonIcon: HTMLElement | null = null;
    private settingsSavePending = false;
    private settingsSaveRunning = false;
    private settingsSavePromise = Promise.resolve();
    /** Stays the same object, as controls and views hold it while it changes. */
    settings: PandocExtendedMarkdownSettings;

    async onload() {
        await this.loadSettings();
        await releaseBundledPandocLuaFilters(this).catch(error => {
            console.warn('Failed to release bundled Pandoc Lua filters.', error);
        });
        
        addIcon(ICONS.LIST_PANEL_ID, ICONS.LIST_PANEL_SVG);

        // Add settings tab
        this.addSettingTab(new PandocExtendedMarkdownSettingTab(this.app, this));
        
        // Register all extensions and processors
        this.registerEditorExtensions();
        this.registerReadingMode();
        
        // Set up mode change detection
        this.setupModeChangeDetection();
        
        // Register example reference suggester
        this.suggester = new ExampleReferenceSuggest(this);
        this.registerEditorSuggest(this.suggester);
        
        // Register custom label reference suggester
        this.customLabelSuggester = new CustomLabelReferenceSuggest(this);
        this.registerEditorSuggest(this.customLabelSuggester);

        // Register fenced div citation suggester
        this.fencedDivSuggester = new FencedDivReferenceSuggest(this);
        this.registerEditorSuggest(this.fencedDivSuggester);
        
        // Register list panel view
        this.registerView(
            VIEW_TYPE_LIST_PANEL,
            (leaf) => new ListPanelView(leaf, this)
        );
        
        // Register all commands
        this.registerCommands();
        registerPandocExportCommands(this, createObsidianPandocOsDependencies().gui);

        this.updateListPanelAvailability();

        // Apply list panel availability once layout is ready
        this.app.workspace.onLayoutReady(() => {
            this.updateListPanelAvailability();
        });
    }

    private registerEditorExtensions(): void {
        // Register CodeMirror extension for live preview with settings
        this.registerEditorExtension(pandocExtendedMarkdownExtension(
            () => this.settings,
            () => {
                const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
                return activeView?.file?.path || null;
            },
            () => this.app,
            () => this as Component
        ));
        
        // Register list autocompletion keymap with highest priority
        this.registerEditorExtension(Prec.highest(keymap.of(createListAutocompletionKeymap(
            () => this.settings
        ))));
        this.registerEditorExtension(Prec.highest(createListEditFilter()));
    }

    private registerReadingMode(): void {
        // Register markdown post-processor for reading mode
        this.registerMarkdownPostProcessor((element, context) => {
            if (isInternalMarkdownFragment(element)) {
                return;
            }

            // Create processor config from current settings
            const vault = this.app.vault as typeof this.app.vault & {
                getConfig(key: 'strictLineBreaks'): boolean;
            };
            const config = createProcessorConfig({ strictLineBreaks: vault.getConfig('strictLineBreaks') }, this.settings);
            // Live Preview renders callouts and the cells of Obsidian's own tables in the same way.
            styleEditorContent(element, this.settings);
            return processReadingMode(element, context, config, this.app);
        });

        const refreshPreviews = (changedFile?: TFile): void => {
            refreshTablePreviews(this.app, changedFile);
            refreshFencedDivPreviews(this.app, changedFile);
            refreshExamplePreviews(this.app, changedFile);
            refreshLabelPreviews(this.app, changedFile);
            // Items in fenced divs have the lines which those give them.
            refreshListMarkerPreviews(this.app, changedFile);
        };
        this.registerEvent(this.app.workspace.on('layout-change', () => refreshPreviews()));
        // Embedded notes get their new text from the same event, but after this plugin.
        this.registerEvent(this.app.metadataCache.on('changed', file => {
            window.setTimeout(() => refreshPreviews(file));
        }));
    }

    private setupModeChangeDetection(): void {
        const updateStates = () => {
            const leaves = this.app.workspace.getLeavesOfType("markdown");
            const hadChanges = pluginStateManager.scanAllLeaves(leaves);
            
            // Only force CodeMirror refresh if there were actual mode changes
            if (hadChanges) {
                // Small delay to ensure mode switch side effects settle before refreshing editors
                window.setTimeout(() => {
                    this.app.workspace.updateOptions();
                }, UI_CONSTANTS.MODE_REFRESH_DELAY_MS);
            }
        };
        
        // Initial scan
        updateStates();
        
        // Register workspace events for mode change detection
        this.registerEvent(this.app.workspace.on("layout-change", updateStates));
        this.registerEvent(this.app.workspace.on("active-leaf-change", updateStates));
        this.registerEvent(this.app.workspace.on("file-open", updateStates));
    }

    private registerCommands(): void {
        // Add command to check Pandoc formatting
        this.addCommand({
            id: COMMANDS.CHECK_PANDOC,
            name: 'Check pandoc formatting',
            editorCallback: (editor: Editor) => {
                const content = editor.getValue();
                const issues = checkPandocFormatting(content, this.settings);
                
                if (issues.length === 0) {
                    new Notice(MESSAGES.PANDOC_COMPLIANT);
                } else {
                    const issueList = issues.map(issue => 
                        `Line ${issue.line}: ${issue.message}`
                    ).join('\n');
                    new Notice(`${MESSAGES.FORMATTING_ISSUES(issues.length)}:\n${issueList}`, UI_CONSTANTS.NOTICE_DURATION_MS);
                }
            }
        });
        
        // Add command to auto-format to pandoc standard
        this.addCommand({
            id: COMMANDS.FORMAT_PANDOC,
            name: 'Format document to pandoc standard',
            editorCallback: (editor: Editor) => {
                const content = editor.getValue();
                const formatted = formatToPandocStandard(content, this.settings);
                
                if (content !== formatted) {
                    editor.setValue(formatted);
                    new Notice(MESSAGES.FORMAT_SUCCESS);
                } else {
                    new Notice(MESSAGES.FORMAT_ALREADY_COMPLIANT);
                }
            }
        });
        
        this.addTermStyleCommand(COMMANDS.TOGGLE_DEFINITION_BOLD, 'bold', BOLD_TERM);
        this.addTermStyleCommand(COMMANDS.TOGGLE_DEFINITION_UNDERLINE, 'underline', UNDERLINED_TERM);

        // Add command to show the source of a table whose cells are edited in place
        this.addCommand({
            id: COMMANDS.EDIT_TABLE_SOURCE,
            name: 'Edit table source',
            editorCheckCallback: (checking, editor) => editTableSource(editor, checking)
        });

        // Add command to open list panel view
        this.addCommand({
            id: COMMANDS.OPEN_LIST_PANEL,
            name: 'Open list panel',
            callback: () => {
                void this.activateListPanelView();
            }
        });
    }

    private addTermStyleCommand(id: string, name: string, style: TermStyle): void {
        this.addCommand({
            id,
            name: `Toggle definition list ${name} style`,
            editorCallback: (editor: Editor) => {
                const content = editor.getValue();
                const toggled = toggleTermStyle(content, style, createTableOptions(this.settings));

                if (content !== toggled) {
                    editor.setValue(toggled);
                    new Notice(MESSAGES.TERM_STYLE_TOGGLED(name));
                } else {
                    new Notice(MESSAGES.NO_DEFINITION_TERMS);
                }
            }
        });
    }

    onunload() {
        // Clear all states on unload
        pluginStateManager.clearAllStates();
        restoreScrollMethods(this.app);
        
        // List panel views will auto-reinitialize when plugin reloads
        // Other cleanup is handled automatically by Obsidian
    }
    
    async activateListPanelView() {
        if (!this.settings.enableListPanel) {
            new Notice(MESSAGES.LIST_PANEL_DISABLED);
            return;
        }
        const { workspace } = this.app;
        
        let leaf: WorkspaceLeaf | null = null;
        const leaves = workspace.getLeavesOfType(VIEW_TYPE_LIST_PANEL);
        
        if (leaves.length > 0) {
            // A leaf with our view already exists, use that
            leaf = leaves[0];
        } else {
            // Our view could not be found in the workspace, create a new leaf
            // in the right sidebar for it
            leaf = workspace.getRightLeaf(false);
            if (leaf) {
                await leaf.setViewState({ type: VIEW_TYPE_LIST_PANEL, active: true });
            }
        }
        
        // "Reveal" the leaf in case it is in a collapsed sidebar
        if (leaf) {
            await workspace.revealLeaf(leaf);
        }
    }

    updateListPanelAvailability(): void {
        if (this.settings.enableListPanel) {
            this.ensureListPanelRibbonIcon();
        } else {
            this.removeListPanelRibbonIcon();
            this.closeListPanelViews();
        }
    }

    private ensureListPanelRibbonIcon(): void {
        if (this.listPanelRibbonIcon) return;
        this.listPanelRibbonIcon = this.addRibbonIcon(ICONS.LIST_PANEL_ID, 'Open list panel', () => {
            void this.activateListPanelView();
        });
    }

    private removeListPanelRibbonIcon(): void {
        if (!this.listPanelRibbonIcon) return;
        this.listPanelRibbonIcon.remove();
        this.listPanelRibbonIcon = null;
    }

    private closeListPanelViews(): void {
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_LIST_PANEL)) {
            leaf.detach();
        }
    }

    /** Show the panels for the current settings. */
    refreshListPanels(): void {
        for (const { view } of this.app.workspace.getLeavesOfType(VIEW_TYPE_LIST_PANEL)) {
            // Obsidian opens a view in the background only once it is needed.
            if (view instanceof ListPanelView) {
                view.refreshPanels();
            }
        }
    }

    async loadSettings() {
        const loadedSettings = await this.loadData() as
            StoredPandocExtendedMarkdownSettings | null;
        this.settings = normalizeSettings(loadedSettings ?? undefined);
    }

    saveSettings(): Promise<void> {
        this.settingsSavePending = true;
        if (!this.settingsSaveRunning) {
            this.settingsSaveRunning = true;
            this.settingsSavePromise = this.flushSettingsSaves();
        }

        return this.settingsSavePromise;
    }

    private async flushSettingsSaves(): Promise<void> {
        try {
            while (this.settingsSavePending) {
                this.settingsSavePending = false;
                await this.saveData(JSON.parse(JSON.stringify(normalizeSettings(this.settings))));
            }
        } finally {
            this.settingsSaveRunning = false;
        }
    }
}

export default PandocExtendedMarkdownPlugin;
