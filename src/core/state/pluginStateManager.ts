import { MarkdownView, WorkspaceLeaf } from 'obsidian';

import type { FencedDivReference } from '../../shared/types/fencedDivTypes';
import type { DocumentLabels } from '../../shared/document/documentLabels';
import type { DocumentExamples } from '../../shared/document/documentExamples';

/** What Reading mode knows about a note, whose elements it gets one by one. */
export interface DocumentState {
    /** The examples in the latest known source of the note. */
    examples?: DocumentExamples;
    /** The custom labels in the latest known source of the note. */
    labels?: DocumentLabels;
    /** The references to the fenced divs of the note by id. */
    fencedDivLabels: Map<string, FencedDivReference>;
    /** The number of examples which were shown while the source was not known. */
    exampleCounter: number;
    /** The numbers and the texts of these examples by label. */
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
    private readonly documentStates = new Map<string, DocumentState>();
    /** The notes which had a view at the last scan. */
    private openPaths = new Set<string>();
    private viewStates = new WeakMap<WorkspaceLeaf, ViewState>();

    getDocumentState(docPath: string): DocumentState {
        let documentState = this.documentStates.get(docPath);
        if (!documentState) {
            documentState = {
                fencedDivLabels: new Map(),
                exampleCounter: 0,
                exampleMap: new Map(),
                exampleContent: new Map()
            };
            this.documentStates.set(docPath, documentState);
        }
        return documentState;
    }

    /** Count a note from its start again. What is read from its source at once can stay. */
    resetDocumentState(docPath: string): void {
        const documentState = this.documentStates.get(docPath);
        if (documentState) {
            documentState.fencedDivLabels.clear();
            documentState.exampleCounter = 0;
            documentState.exampleMap.clear();
            documentState.exampleContent.clear();
        }
    }

    incrementExampleCounter(docPath: string): number {
        return ++this.getDocumentState(docPath).exampleCounter;
    }

    setLabeledExample(docPath: string, label: string, number: number, content?: string): void {
        const documentState = this.getDocumentState(docPath);
        documentState.exampleMap.set(label, number);
        if (content) {
            documentState.exampleContent.set(label, content);
        }
    }

    getLabeledExampleNumber(docPath: string, label: string): number | undefined {
        return this.getDocumentState(docPath).exampleMap.get(label);
    }

    getLabeledExampleContent(docPath: string, label: string): string | undefined {
        return this.getDocumentState(docPath).exampleContent.get(label);
    }

    /** Update the states of all leaves, and tell whether any note or mode has changed. */
    scanAllLeaves(leaves: WorkspaceLeaf[]): boolean {
        const markdownLeaves = leaves.filter(({ view }) => view?.getViewType() === 'markdown');
        const hasChanged = markdownLeaves.map(leaf => this.updateViewState(leaf)).includes(true);
        this.forgetClosedDocuments(markdownLeaves);
        return hasChanged;
    }

    /** What still shows a closed note, such as an embed, reads its source again if it needs that. */
    private forgetClosedDocuments(leaves: WorkspaceLeaf[]): void {
        const openPaths = new Set(leaves.map(leaf => this.viewStates.get(leaf)?.filePath)
            .filter(path => typeof path === 'string'));
        for (const path of this.openPaths) {
            if (!openPaths.has(path)) {
                this.documentStates.delete(path);
            }
        }
        this.openPaths = openPaths;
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
            this.resetDocumentState(previousPath);
        }
        if (previousPath && filePath && previousPath !== filePath) {
            this.resetDocumentState(filePath);
        }
    }

    clearAllStates(): void {
        this.documentStates.clear();
        this.openPaths.clear();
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
