// External libraries
import { MarkdownView, WorkspaceLeaf } from 'obsidian';

// Types
import type { FencedDivReference } from '../../shared/types/fencedDivTypes';
import type { DocumentLabels } from '../../shared/utils/documentLabels';
import type { DocumentExamples } from '../../shared/utils/exampleNumbers';

// Constants
import { UI_CONSTANTS } from '../constants';

/** What Reading mode knows about a note, whose elements it gets one by one. */
export interface DocumentCounters {
    /** The examples in the latest known source of the note. */
    examples?: DocumentExamples;
    /** The custom labels in the latest known source of the note. */
    labels?: DocumentLabels;
    /** The references to the fenced divs of the note by id. */
    fencedDivLabels: Map<string, FencedDivReference>;
    /** Counts the items of lists with a `#`, also while the source is known. */
    hashCounter: number;
    /** Counts examples while the source is not known, as the next two do. */
    exampleCounter: number;
    exampleMap: Map<string, number>;
    exampleContent: Map<string, string>;
}

interface ViewState {
    mode: 'reading' | 'live' | 'source';
    filePath: string | null;
}

/**
 * Keeps what Reading mode has to remember between the elements of a note.
 *
 * The editor only writes the examples, labels and divs of its note, as callouts and tables in it go
 * through Reading mode as well. The sidebar reads the text of the note itself.
 */
export class PluginStateManager {
    private readonly documentCounters = new Map<string, DocumentCounters>();
    private viewStates = new WeakMap<WorkspaceLeaf, ViewState>();
    /** The marks of elements which are not to be processed again. */
    private readonly processedElements = new WeakMap<Element, Map<string, unknown>>();
    /** The notes whose elements are processed again in spite of their marks. */
    private readonly documentsNeedingReprocess = new Set<string>();

    getDocumentCounters(docPath: string): DocumentCounters {
        let counters = this.documentCounters.get(docPath);
        if (!counters) {
            counters = {
                fencedDivLabels: new Map(),
                hashCounter: 0,
                exampleCounter: 0,
                exampleMap: new Map(),
                exampleContent: new Map()
            };
            this.documentCounters.set(docPath, counters);
        }
        return counters;
    }

    /** Count a note from its start again. What is read from its source at once can stay. */
    resetDocumentCounters(docPath: string): void {
        const counters = this.documentCounters.get(docPath);
        if (counters) {
            counters.fencedDivLabels.clear();
            counters.hashCounter = 0;
            counters.exampleCounter = 0;
            counters.exampleMap.clear();
            counters.exampleContent.clear();
        }
        this.documentsNeedingReprocess.add(docPath);
    }

    incrementExampleCounter(docPath: string): number {
        return ++this.getDocumentCounters(docPath).exampleCounter;
    }

    incrementHashCounter(docPath: string): number {
        return ++this.getDocumentCounters(docPath).hashCounter;
    }

    setLabeledExample(docPath: string, label: string, number: number, content?: string): void {
        const counters = this.getDocumentCounters(docPath);
        counters.exampleMap.set(label, number);
        if (content) {
            counters.exampleContent.set(label, content);
        }
    }

    getLabeledExampleNumber(docPath: string, label: string): number | undefined {
        return this.getDocumentCounters(docPath).exampleMap.get(label);
    }

    getLabeledExampleContent(docPath: string, label: string): string | undefined {
        return this.getDocumentCounters(docPath).exampleContent.get(label);
    }

    markElementProcessed(element: Element, key: string, value: unknown): void {
        const marks = this.processedElements.get(element) ?? new Map<string, unknown>();
        this.processedElements.set(element, marks.set(key, value));
    }

    isElementProcessed(element: Element, key: string, docPath?: string): boolean {
        if (docPath && this.documentsNeedingReprocess.has(docPath)) {
            return false;
        }
        return this.processedElements.get(element)?.has(key) ?? false;
    }

    /** Update the states of all leaves, and tell whether any note or mode has changed. */
    scanAllLeaves(leaves: WorkspaceLeaf[]): boolean {
        return leaves.filter(({ view }) => view?.getViewType() === 'markdown')
            .map(leaf => this.updateViewState(leaf))
            .includes(true);
    }

    private updateViewState(leaf: WorkspaceLeaf): boolean {
        const view = leaf.view as MarkdownView;
        const previous = this.viewStates.get(leaf);
        const current: ViewState = { mode: getViewMode(view), filePath: view.file?.path ?? null };
        this.viewStates.set(leaf, current);

        if (previous?.mode === current.mode && previous.filePath === current.filePath) {
            return false;
        }
        this.resetChangedDocuments(previous, current);
        return true;
    }

    private resetChangedDocuments(previous: ViewState | undefined, current: ViewState): void {
        const previousPath = previous?.filePath;
        const { filePath } = current;
        if (previousPath && previous.mode === 'reading' && current.mode !== 'reading') {
            this.resetDocumentCounters(previousPath);
        }
        if (previousPath && filePath && previousPath !== filePath) {
            this.resetDocumentCounters(filePath);
        }
        if (filePath && current.mode === 'reading') {
            // Obsidian first has to give all elements to the processors.
            window.setTimeout(() => {
                this.documentsNeedingReprocess.delete(filePath);
            }, UI_CONSTANTS.STATE_TRANSITION_DELAY_MS);
        }
    }

    clearAllStates(): void {
        this.documentCounters.clear();
        this.documentsNeedingReprocess.clear();
        this.viewStates = new WeakMap();
    }
}

function getViewMode(view: MarkdownView): ViewState['mode'] {
    const state = view.getState();
    if (state.mode === 'preview') {
        return 'reading';
    }
    // Live Preview is a source mode, too.
    return state.source ? 'source' : 'live';
}

/** All views share this one. */
export const pluginStateManager = new PluginStateManager();
