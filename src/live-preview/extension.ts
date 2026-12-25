import type { Extension } from '@codemirror/state';
import type { DecorationSet, PluginValue, ViewUpdate } from '@codemirror/view';
import type { PandocExtendedMarkdownSettings } from '../shared/types/settingsTypes';
import type { PreviewContext } from './widgets/ReferenceWidget';

import { syntaxTree } from '@codemirror/language';
import { Prec } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { pluginStateManager } from '../core/state/pluginStateManager';
import { getEnabledTextStyles, TEXT_STYLE_DEFINITIONS } from '../shared/textStyles/textStyles';
import { updateFencedDivLabels } from '../shared/document/documentDivs';
import { withErrorBoundary } from '../shared/errorHandler';
import { fencedDivDragExtension } from './fencedDivDrag/dragExtension';
import { DocumentScan } from './document/documentScan';
import { createDecorations } from './decorations/createDecorations';
import { isInCellEditor } from './tables/cellEditorHost';
import { pandocTableExtension } from './tables/tableExtension';
import { createTextStyleDecorations } from './textStyles/textStyleDecorations';
import { createTextStyleLinkHandlers } from './textStyles/textStyleLinks';

type Host = Omit<PreviewContext, 'references'>;

const REBUILD_INTERVAL_MS = 100;

/** Everything which this plugin renders in Live Preview. */
export function pandocExtendedMarkdownExtension(
    getSettings: () => PandocExtendedMarkdownSettings,
    host: Host
): Extension {
    const getApp = (): Host['app'] => host.app;
    return [
        pandocTableExtension(getSettings, getApp),
        createDecorationPlugin(getSettings, host),
        createTextStyleLinkHandlers(getApp),
        fencedDivDragExtension(getSettings)
    ];
}

function createDecorationPlugin(
    getSettings: () => PandocExtendedMarkdownSettings,
    host: Host
): ViewPlugin<LivePreviewDecorations> {
    return ViewPlugin.define(view => new LivePreviewDecorations(view, getSettings, host), {
        decorations: plugin => plugin.decorations,
        provide: plugin => [
            // Low precedence puts styled text around the widgets of other decorations.
            Prec.lowest(EditorView.decorations.of(view =>
                view.plugin(plugin)?.textStyles ?? Decoration.none)),
            // Lets styles apply to the elements which Obsidian creates for HTML spans.
            EditorView.editorAttributes.of(() => ({
                class: getEnabledTextStyles(getSettings())
                    .map(style => TEXT_STYLE_DEFINITIONS[style].enabledClass)
                    .join(' ')
            }))
        ]
    });
}

/** Keeps the decorations of an editor up to date, without reading long notes at each keystroke. */
class LivePreviewDecorations implements PluginValue {
    decorations: DecorationSet = Decoration.none;
    /** Separate, as styled text encloses the other decorations. */
    textStyles: DecorationSet = Decoration.none;
    /** Set after an edit, until there has been no other one for a while. */
    private editTimer: number | null = null;
    /** Set after a rebuild while scrolling, until the next one is allowed. */
    private scrollTimer: number | null = null;
    private hasScrolledOn = false;
    private isRebuildDue = false;

    constructor(
        view: EditorView,
        private readonly getSettings: () => PandocExtendedMarkdownSettings,
        private readonly host: Host
    ) {
        this.rebuild(view);
    }

    update(update: ViewUpdate): void {
        const { changes, docChanged, selectionSet, startState, state, view, viewportChanged } = update;
        const isModeChanged = isLivePreview(startState) !== isLivePreview(state);
        if (this.isRebuildDue) {
            this.isRebuildDue = false;
            this.rebuild(view);
        } else if (docChanged) {
            this.decorations = this.decorations.map(changes);
            this.textStyles = this.textStyles.map(changes);
            this.rebuildAfterEdits(view);
        } else if (selectionSet || isModeChanged) {
            if (this.editTimer === null) {
                this.stopScrollTimer();
                this.rebuild(view);
            }
        } else if (viewportChanged) {
            this.rebuildWhileScrolling(view);
        } else if (syntaxTree(startState) !== syntaxTree(state)) {
            // Obsidian parsed more of a long document, whose tokens text styles depend on.
            this.rebuildTextStyles(view);
        }
    }

    destroy(): void {
        this.stopEditTimer();
        this.stopScrollTimer();
    }

    private rebuildAfterEdits(view: EditorView): void {
        this.stopEditTimer();
        this.stopScrollTimer();
        this.editTimer = window.setTimeout(() => {
            this.editTimer = null;
            this.requestRebuild(view);
        }, REBUILD_INTERVAL_MS);
    }

    private rebuildWhileScrolling(view: EditorView): void {
        if (this.scrollTimer !== null) {
            this.hasScrolledOn = true;
            return;
        }
        this.rebuild(view);
        this.scrollTimer = window.setTimeout(() => {
            const isOutdated = this.hasScrolledOn;
            this.stopScrollTimer();
            if (isOutdated) {
                this.requestRebuild(view);
            }
        }, REBUILD_INTERVAL_MS);
    }

    /** An editor only takes new decorations in an update. */
    private requestRebuild(view: EditorView): void {
        this.isRebuildDue = true;
        view.dispatch({});
    }

    private stopEditTimer(): void {
        window.clearTimeout(this.editTimer ?? undefined);
        this.editTimer = null;
    }

    private stopScrollTimer(): void {
        window.clearTimeout(this.scrollTimer ?? undefined);
        this.scrollTimer = null;
        this.hasScrolledOn = false;
    }

    private rebuild(view: EditorView): void {
        this.decorations = isLivePreview(view.state)
            // CodeMirror removes a plugin after an error, with all that it shows in the editor.
            ? withErrorBoundary(
                () => createDecorations(view, this.getSettings(), this.host), Decoration.none, 'Update Live Preview')
            : Decoration.none;
        this.rebuildTextStyles(view);
        publishDocumentNumbers(view, this.getSettings());
    }

    private rebuildTextStyles(view: EditorView): void {
        this.textStyles = isLivePreview(view.state)
            ? createTextStyleDecorations(view, this.getSettings())
            : Decoration.none;
    }
}

function isLivePreview(state: EditorView['state']): boolean {
    return state.field(editorLivePreviewField);
}

/** Obsidian renders callouts like in Reading mode, but without telling what else is in the note. */
function publishDocumentNumbers({ dom, state }: EditorView, settings: PandocExtendedMarkdownSettings): void {
    const path = state.field(editorInfoField, false)?.file?.path;
    if (!path || !isLivePreview(state) || isInCellEditor(dom)) {
        return;
    }
    const { examples, fencedDivs, labels } = DocumentScan.of(state.doc, settings);
    const documentState = pluginStateManager.getDocumentState(path);
    documentState.examples = examples;
    documentState.labels = labels;
    updateFencedDivLabels(documentState.fencedDivLabels, fencedDivs);
}
