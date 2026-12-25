import { Component, EditorPosition, MarkdownRenderer, MarkdownView, Notice } from 'obsidian';

import { PanelCollectionOptions, PanelItemSpec, PanelModule } from './PanelTypes';
import { PandocExtendedMarkdownPlugin } from '../../../core/main';
import { MESSAGES } from '../../../core/constants';
import { INLINE_START } from '../../../shared/rendering/inlineParagraphs';
import { ReferenceContext, replaceReferences } from '../../../shared/rendering/references';
import { isCustomLabelListsEnabled, isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { DocumentDivs } from '../../../shared/utils/documentDivs';
import { DocumentLabels } from '../../../shared/utils/documentLabels';
import { handleError } from '../../../shared/utils/errorHandler';
import { DocumentExamples } from '../../../shared/utils/exampleNumbers';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { highlightCursorLine } from '../../editor/highlightUtils';
import { StructuredPanelCollection } from '../StructuredPanelCollection';

const REFERENCE_START = /^\s*(?:\(@|\{::)/;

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
    private references: ReferenceContext | null = null;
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
        this.references = this.createReferenceContext(content);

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

    /** Find what the references in the items show, wherever they refer to. */
    private createReferenceContext(content: string): ReferenceContext {
        const { settings } = this.plugin;
        const options = createTableOptions(settings);
        const examples = DocumentExamples.read(
            isSyntaxFeatureEnabled(settings, 'enableExampleLists') ? content : '', options);
        const labels = DocumentLabels.read(isCustomLabelListsEnabled(settings) ? content : '', options);
        const divs = DocumentDivs.read(content.split('\n'), settings);
        return {
            getExampleNumber: label => examples.getLabeled(label)?.number,
            getCustomLabel: rawLabel => labels.getLabel(rawLabel),
            getDivReference: id => divs.labels.get(id)?.referenceText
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
        const texts = contents.map(content => this.resolveReferences(content));
        const render = (element: HTMLElement, text: string, component: Component): Promise<void> =>
            MarkdownRenderer.render(this.plugin.app, text, element, '', component);
        return {
            renderedText: texts.join('\0'),
            renderContent: async (element, component) => {
                if (texts.length === 1) {
                    await render(element, texts[0], component);
                    return;
                }
                const list = element.appendChild(document.createElement('ul'));
                await Promise.all(texts.map(text =>
                    render(list.appendChild(document.createElement('li')), text, component)));
            }
        };
    }

    private resolveReferences(content: string): string {
        const text = this.references ? replaceReferences(content, this.references) : content;
        // A number or label at the start would look like the marker of a list.
        return REFERENCE_START.test(content) && text !== content ? `${INLINE_START}${text}` : text;
    }

    protected navigateToSource(activeView: MarkdownView, position: EditorPosition): void {
        const leaves = this.plugin.app.workspace.getLeavesOfType('markdown');
        const targetLeaf = leaves.find(leaf => leaf.view === activeView);
        if (targetLeaf) {
            this.plugin.app.workspace.setActiveLeaf(targetLeaf, { focus: true });
        }

        activeView.editor.setCursor(position);
        activeView.editor.scrollIntoView({ from: position, to: position }, true);
        highlightCursorLine(activeView);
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
