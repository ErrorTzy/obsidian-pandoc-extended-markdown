import { Component, EditorPosition, MarkdownView, Notice } from 'obsidian';

import { PanelCollectionOptions, PanelItemSpec, PanelModule } from './PanelTypes';
import { PandocExtendedMarkdownPlugin } from '../../../core/main';
import { MESSAGES } from '../../../core/constants';
import { ProcessingContext, processContent } from '../../../shared/rendering/ContentProcessorRegistry';
import { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import { extractExampleLists } from '../../../shared/extractors/exampleListExtractor';
import { extractCustomLabels } from '../../../shared/extractors/customLabelExtractor';
import { extractFencedDivs } from '../../../shared/extractors/fencedDivExtractor';
import {
    isCustomLabelListsEnabled,
    isFencedDivExtrasEnabled,
    isSyntaxFeatureEnabled
} from '../../../shared/types/settingsTypes';
import { FencedDivTypeCounters, createFencedDivReference } from '../../../shared/utils/fencedDivReferenceMetadata';
import { handleError } from '../../../shared/utils/errorHandler';
import { highlightLine } from '../../editor/highlightUtils';
import { StructuredPanelCollection } from '../StructuredPanelCollection';
import { renderContentWithMath } from '../utils/viewInteractions';

/** What the shown items were made of. */
interface PanelSource {
    view: MarkdownView;
    path: string;
    content: string;
    settings: string;
}

/**
 * Base class for all panel modules.
 * Provides common lifecycle management, state handling, and update mechanisms.
 */
export abstract class BasePanelModule implements PanelModule {
    abstract id: string;
    abstract displayName: string;
    abstract icon: string;

    isActive = false;

    protected plugin: PandocExtendedMarkdownPlugin;
    protected containerEl: HTMLElement | null = null;
    protected lastActiveMarkdownView: MarkdownView | null = null;
    protected abortController: AbortController | null = null;
    protected currentContext: ProcessingContext = {};
    protected readonly expandedItemKeys = new Set<string>();
    private activeNotePath: string | null = null;
    private shownSource: PanelSource | null = null;
    private collection: StructuredPanelCollection | null = null;

    constructor(plugin: PandocExtendedMarkdownPlugin) {
        this.plugin = plugin;
    }

    onActivate(containerEl: HTMLElement, activeView: MarkdownView | null): void {
        this.isActive = true;
        this.containerEl = containerEl;
        this.lastActiveMarkdownView = activeView;
        this.updateContent(activeView);
    }

    onDeactivate(): void {
        this.isActive = false;
        this.abortRendering();
        if (this.containerEl) {
            this.containerEl.empty();
            this.containerEl = null;
        }
        this.cleanupModuleData();
    }

    onUpdate(activeView: MarkdownView | null): void {
        if (!this.isActive || !this.containerEl) return;

        if (activeView && activeView.file) {
            this.lastActiveMarkdownView = activeView;
        } else if (!activeView) {
            activeView = this.lastActiveMarkdownView;
        }

        this.updateContent(activeView);
    }

    shouldUpdate(): boolean {
        return this.isActive;
    }

    destroy(): void {
        this.onDeactivate();
        this.lastActiveMarkdownView = null;
        this.activeNotePath = null;
        this.expandedItemKeys.clear();
    }

    /**
     * Main update method that orchestrates content extraction and rendering. It is called on
     * each edit, but also when only the active tab or the layout has changed.
     */
    protected updateContent(activeView: MarkdownView | null): void {
        if (!this.containerEl) return;

        if (!activeView || !activeView.file) {
            this.abortRendering();
            this.containerEl.empty();
            this.showNoFileMessage();
            return;
        }

        const { path } = activeView.file;
        const content = activeView.editor.getValue();
        const settings = JSON.stringify(this.plugin.settings);
        const shown = this.shownSource;
        if (shown?.view === activeView && shown.path === path &&
            shown.content === content && shown.settings === settings) {
            return;
        }
        if (!this.abortController || shown?.path !== path || shown.settings !== settings) {
            this.abortRendering();
            this.abortController = new AbortController();
            this.containerEl.empty();
        }
        this.shownSource = { view: activeView, path, content, settings };
        this.resetStateForNoteChange(path);

        // Extract module-specific data
        this.extractData(content);

        // Build context for reference processing
        this.buildRenderingContext(content);

        // Render the content
        this.renderContent(activeView);
    }

    /**
     * Shows a message when no file is open.
     */
    protected showNoFileMessage(): void {
        if (!this.containerEl) return;

        this.containerEl.createEl('div', {
            text: MESSAGES.NO_ACTIVE_FILE
        });
    }

    /**
     * Builds the rendering context for processing references.
     * Common implementation that can be overridden if needed.
     */
    protected buildRenderingContext(content: string): void {
        const exampleLabels = new Map<string, number>();
        const exampleContent = new Map<string, string>();

        if (isSyntaxFeatureEnabled(this.plugin.settings, 'enableExampleLists')) {
            const exampleItems = extractExampleLists(content, this.plugin.settings);
            exampleItems.forEach(item => {
                const label = item.rawLabel.substring(1);
                // References show the first of several examples with the same label.
                if (label && !exampleLabels.has(label)) {
                    exampleLabels.set(label, item.renderedNumber);
                    exampleContent.set(label, item.content.trim());
                }
            });
        }

        const customLabelMap = new Map<string, string>();
        const rawToProcessed = new Map<string, string>();

        if (isCustomLabelListsEnabled(this.plugin.settings)) {
            const customLabels = extractCustomLabels(content, this.plugin.settings);
            customLabels.forEach(label => {
                customLabelMap.set(label.rawLabel, label.content);
                if (label.processedLabel !== label.rawLabel) {
                    rawToProcessed.set(label.rawLabel, label.processedLabel);
                }
            });
        }

        const fencedDivLabels = new Map<string, FencedDivReference>();
        if (isFencedDivExtrasEnabled(this.plugin.settings)) {
            const fencedDivs = extractFencedDivs(content, this.plugin.settings);
            const typeCounters: FencedDivTypeCounters = new Map();
            fencedDivs.forEach(item => {
                if (!item.label || fencedDivLabels.has(item.label)) {
                    return;
                }

                fencedDivLabels.set(
                    item.label,
                    createFencedDivReference(
                        item.label,
                        item.title,
                        item.classes,
                        item.lineNumber + 1,
                        item.content,
                        typeCounters
                    )
                );
            });
        }

        this.currentContext = {
            exampleLabels,
            exampleContent,
            customLabels: customLabelMap,
            rawToProcessed,
            fencedDivLabels
        };
    }

    /**
     * Extract module-specific data from the content.
     * Must be implemented by subclasses.
     */
    protected abstract extractData(content: string): void;

    /**
     * Render the module-specific content.
     * Must be implemented by subclasses.
     */
    protected abstract renderContent(activeView: MarkdownView): void;

    /**
     * Clean up module-specific data.
     * Should be implemented by subclasses if they have data to clean up.
     */
    protected cleanupModuleData(): void {
        // Default implementation does nothing
        // Subclasses should override to clean up their specific data
    }

    protected renderCollection(options: Omit<PanelCollectionOptions, 'expandedKeys'>): void {
        if (!this.containerEl || !this.abortController) {
            return;
        }
        const collectionOptions = { ...options, expandedKeys: this.expandedItemKeys };
        if (this.collection) {
            this.collection.update(collectionOptions);
            return;
        }
        this.collection = new StructuredPanelCollection(
            this.containerEl, collectionOptions, this.abortController.signal);
        this.collection.render();
    }

    /** Render Markdown whose references are replaced, again only if the result changes. */
    protected renderMarkdown(...contents: string[]): Required<Pick<PanelItemSpec, 'renderedText' | 'renderContent'>> {
        const context = this.currentContext;
        const render = (element: HTMLElement, content: string, component: Component) =>
            renderContentWithMath(element, content, this.plugin.app, component, context);
        return {
            renderedText: contents.map(content => processContent(content, context)).join('\0'),
            renderContent: async (element, component) => {
                if (contents.length === 1) {
                    await render(element, contents[0], component);
                    return;
                }
                const list = element.appendChild(document.createElement('ul'));
                await Promise.all(contents.map(content =>
                    render(list.appendChild(document.createElement('li')), content, component)));
            }
        };
    }

    protected navigateToSource(
        activeView: MarkdownView | null,
        position: EditorPosition | null,
        lineNumber?: number
    ): void {
        if (!activeView?.editor) {
            return;
        }

        const leaves = this.plugin.app.workspace.getLeavesOfType('markdown');
        const targetLeaf = leaves.find(leaf => leaf.view === activeView);
        if (targetLeaf) {
            this.plugin.app.workspace.setActiveLeaf(targetLeaf, { focus: true });
        }

        const target = position ?? { line: lineNumber ?? 0, ch: 0 };
        activeView.editor.setCursor(target);
        activeView.editor.scrollIntoView({ from: target, to: target }, true);
        highlightLine(activeView, lineNumber ?? target.line);
    }

    protected copyText(text: string): void {
        void navigator.clipboard.writeText(text)
            .then(() => new Notice(MESSAGES.LABEL_COPIED))
            .catch(error => handleError(error, 'Copy panel reference'));
    }

    private resetStateForNoteChange(notePath: string): void {
        if (this.activeNotePath !== null && this.activeNotePath !== notePath) {
            this.expandedItemKeys.clear();
        }
        this.activeNotePath = notePath;
    }

    /** Remove all items, with their observers and event listeners. */
    private abortRendering(): void {
        this.abortController?.abort();
        this.abortController = null;
        this.collection = null;
        this.shownSource = null;
    }
}
