import { Component, EditorPosition, MarkdownRenderer, MarkdownView, Notice } from 'obsidian';

import type { PandocBlockOptions } from '../../../shared/tables/blockWalker';
import type { PandocExtendedMarkdownPlugin } from '../../../core/main';
import type { PanelCollectionOptions, PanelItemSpec } from './PanelTypes';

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
import { createPanelElement } from '../panelElements';
import { StructuredPanelCollection } from '../StructuredPanelCollection';

const REFERENCE_START = /^\s*(?:\(@|\{::)/;

/** A note whose syntax is read once for all items and the references in them. */
export interface PanelNote {
    text: string;
    options: PandocBlockOptions;
    examples: DocumentExamples;
    labels: DocumentLabels;
    divs: DocumentDivs;
}

/** What the shown items were made of. */
interface PanelSource {
    view: MarkdownView;
    path: string;
    text: string;
    settings: string;
}

/** Lists what a note has of one syntax. It is told when to show itself, and when the note changes. */
export abstract class BasePanelModule {
    abstract id: string;
    abstract displayName: string;
    abstract icon: string;

    protected abstract readonly appearance: Pick<PanelCollectionOptions,
        'containerClassName' | 'emptyClassName' | 'emptyMessage'>;

    private containerEl: HTMLElement | null = null;
    /** Ends the rendering of the shown items. */
    private abortController: AbortController | null = null;
    private collection: StructuredPanelCollection | null = null;
    private shownSource: PanelSource | null = null;
    private references: ReferenceContext | null = null;
    /** They stay the same while other panels are shown, but not for another note. */
    private readonly expandedKeys = new Set<string>();
    private notePath: string | null = null;

    constructor(protected readonly plugin: PandocExtendedMarkdownPlugin) {}

    /**
     * Describe the items in the order in which they are listed. Their keys may be the same, as
     * the panel then tells them apart by their order.
     */
    protected abstract createItems(note: PanelNote): PanelItemSpec[];

    onActivate(containerEl: HTMLElement, view: MarkdownView | null): void {
        this.containerEl = containerEl;
        this.onUpdate(view);
    }

    onDeactivate(): void {
        this.abortRendering();
        this.containerEl?.empty();
        this.containerEl = null;
    }

    /** This is called on each edit, but also when only the active tab or the layout has changed. */
    onUpdate(view: MarkdownView | null): void {
        if (!this.containerEl) {
            return;
        }
        if (!view?.file) {
            this.abortRendering();
            this.containerEl.replaceChildren(this.createEmptyMessage(MESSAGES.NO_ACTIVE_FILE));
            return;
        }

        const { path } = view.file;
        const text = view.editor.getValue();
        const settings = JSON.stringify(this.plugin.settings);
        const shown = this.shownSource;
        if (shown?.view === view && shown.path === path && shown.text === text && shown.settings === settings) {
            return;
        }
        if (!this.abortController || shown?.path !== path || shown.settings !== settings) {
            this.abortRendering();
            this.containerEl.empty();
        }
        if (this.notePath !== path) {
            this.expandedKeys.clear();
            this.notePath = path;
        }
        this.shownSource = { view, path, text, settings };

        const note = this.readNote(text);
        this.references = createReferenceContext(note);
        this.showItems(this.containerEl, numberEqualKeys(this.createItems(note)));
    }

    private readNote(text: string): PanelNote {
        const { settings } = this.plugin;
        const options = createTableOptions(settings);
        return {
            text,
            options,
            examples: DocumentExamples.read(
                isSyntaxFeatureEnabled(settings, 'enableExampleLists') ? text : '', options),
            labels: DocumentLabels.read(isCustomLabelListsEnabled(settings) ? text : '', options),
            divs: DocumentDivs.read(text.split('\n'), settings)
        };
    }

    private showItems(containerEl: HTMLElement, items: PanelItemSpec[]): void {
        const options = { ...this.appearance, title: this.displayName, items, expandedKeys: this.expandedKeys };
        if (this.collection) {
            this.collection.update(options);
            return;
        }
        this.abortController = new AbortController();
        this.collection = new StructuredPanelCollection(containerEl, options, this.abortController.signal);
        this.collection.render();
    }

    private createEmptyMessage(message: string): HTMLElement {
        const element = createPanelElement('div', this.appearance.emptyClassName ?? '');
        element.textContent = message;
        return element;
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

    protected navigateToSource(position: EditorPosition): void {
        const view = this.shownSource?.view;
        if (!view) {
            return;
        }
        const { workspace } = this.plugin.app;
        const leaf = workspace.getLeavesOfType('markdown').find(markdownLeaf => markdownLeaf.view === view);
        if (leaf) {
            workspace.setActiveLeaf(leaf, { focus: true });
        }
        view.editor.setCursor(position);
        view.editor.scrollIntoView({ from: position, to: position }, true);
        highlightCursorLine(view);
    }

    protected copyText(text: string): void {
        void navigator.clipboard.writeText(text)
            .then(() => new Notice(MESSAGES.LABEL_COPIED))
            .catch(error => handleError(error, 'Copy panel reference'));
    }

    /** Remove all items, with their observers and event listeners. */
    private abortRendering(): void {
        this.abortController?.abort();
        this.abortController = null;
        this.collection = null;
        this.shownSource = null;
    }
}

/** Find what the references in the items show, wherever they refer to. */
function createReferenceContext({ examples, labels, divs }: PanelNote): ReferenceContext {
    return {
        getExampleNumber: label => examples.getLabeled(label)?.number,
        getCustomLabel: rawLabel => labels.getLabel(rawLabel),
        getDivReference: id => divs.labels.get(id)?.referenceText
    };
}

function numberEqualKeys(items: PanelItemSpec[]): PanelItemSpec[] {
    const counts = new Map<string, number>();
    return items.map(item => {
        const count = counts.get(item.key) ?? 0;
        counts.set(item.key, count + 1);
        return { ...item, key: `${item.key}:${count}` };
    });
}
