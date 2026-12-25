import { syntaxTree } from '@codemirror/language';
import { Extension, Prec, RangeSetBuilder } from '@codemirror/state';
import { EditorView, ViewPlugin, ViewUpdate, Decoration, DecorationSet } from '@codemirror/view';
import { editorLivePreviewField, App, Component } from 'obsidian';
import { PandocExtendedMarkdownSettings } from '../core/settings';
import { getEnabledTextStyles, TEXT_STYLE_DEFINITIONS } from '../shared/textStyles/textStyles';
import { pluginStateManager } from '../core/state/pluginStateManager';

// Pipeline imports
import { ProcessingPipeline } from './pipeline/ProcessingPipeline';
import { HashListProcessor, FancyListProcessor, ExampleListProcessor, CustomLabelProcessor, DefinitionProcessor, FencedDivProcessor, StandardListProcessor, ListContinuationProcessor } from './pipeline/structural';
import { ExampleReferenceProcessor, SuperscriptProcessor, SubscriptProcessor, SmartDashProcessor, CustomLabelReferenceProcessor, FencedDivReferenceProcessor } from './pipeline/inline';
import { fencedDivDragExtension } from './fencedDivDrag/dragExtension';
import { pandocTableExtension, renderedTableLines } from './tables/tableExtension';
import { createTextStyleDecorations } from './textStyles/textStyleDecorations';
import { createTextStyleLinkHandlers } from './textStyles/textStyleLinks';

// Main view plugin for rendering Pandoc extended markdown
const pandocExtendedMarkdownPlugin = (
    getSettings: () => PandocExtendedMarkdownSettings, 
    getDocPath: () => string | null,
    getApp?: () => App | undefined,
    getComponent?: () => Component | undefined
) => ViewPlugin.fromClass(
    class PandocExtendedMarkdownView {
        decorations: DecorationSet;
        /** Separate, as styled text encloses the other decorations. */
        textStyles: DecorationSet;
        private pipeline: ProcessingPipeline;
        private rebuildTimer: number | null = null;
        private viewportRebuildTimer: number | null = null;
        private rebuildRequested = false;
        private viewportRebuildRequested = false;
        private viewportTrailingRebuildRequested = false;
        private readonly rebuildDelayMs = 100;
        private readonly viewportRebuildThrottleMs = 100;

        constructor(view: EditorView) {
            this.initializePipeline(getApp, getComponent);
            this.rebuildDecorations(view);
        }
        
        private initializePipeline(getApp?: () => App | undefined, getComponent?: () => Component | undefined): void {
            const app = getApp ? getApp() : undefined;
            const component = getComponent ? getComponent() : undefined;
            this.pipeline = new ProcessingPipeline(pluginStateManager, app, component);
            
            // Register structural processors
            this.pipeline.registerStructuralProcessor(new HashListProcessor());
            this.pipeline.registerStructuralProcessor(new FancyListProcessor());
            this.pipeline.registerStructuralProcessor(new FencedDivProcessor());
            // StandardListProcessor only adds source-marker classes; Obsidian keeps
            // ownership of native unordered list rendering and editing behavior.
            this.pipeline.registerStructuralProcessor(new StandardListProcessor());
            this.pipeline.registerStructuralProcessor(new ExampleListProcessor());
            this.pipeline.registerStructuralProcessor(new CustomLabelProcessor());
            this.pipeline.registerStructuralProcessor(new DefinitionProcessor());
            // ListContinuationProcessor must be registered last to run after all list processors
            this.pipeline.registerStructuralProcessor(new ListContinuationProcessor());
            
            // Register inline processors
            this.pipeline.registerInlineProcessor(new ExampleReferenceProcessor());
            this.pipeline.registerInlineProcessor(new FencedDivReferenceProcessor());
            this.pipeline.registerInlineProcessor(new SuperscriptProcessor());
            this.pipeline.registerInlineProcessor(new SubscriptProcessor());
            this.pipeline.registerInlineProcessor(new SmartDashProcessor());
            this.pipeline.registerInlineProcessor(new CustomLabelReferenceProcessor());
        }

        update(update: ViewUpdate) {
            // Check if live preview state changed
            const prevLivePreview = update.startState.field(editorLivePreviewField);
            const currLivePreview = update.state.field(editorLivePreviewField);
            const livePreviewChanged = prevLivePreview !== currLivePreview;

            if (this.rebuildRequested || this.viewportRebuildRequested) {
                this.rebuildRequested = false;
                this.viewportRebuildRequested = false;
                this.rebuildDecorations(update.view);
                return;
            }

            if (update.docChanged) {
                this.decorations = this.decorations.map(update.changes);
                this.textStyles = this.textStyles.map(update.changes);
                this.clearScheduledViewportRebuild();
                this.scheduleRebuild(update.view);
                return;
            }

            if (this.rebuildTimer !== null && (update.selectionSet || livePreviewChanged)) {
                return;
            }

            if (update.selectionSet || livePreviewChanged) {
                this.clearScheduledViewportRebuild();
                this.rebuildDecorations(update.view);
                return;
            }

            if (update.viewportChanged) {
                this.scheduleViewportRebuild(update.view);
            } else if (syntaxTree(update.startState) !== syntaxTree(update.state)) {
                // Obsidian parsed more of a long document, whose tokens text styles depend on.
                this.rebuildTextStyles(update.view);
            }
        }

        destroy() {
            this.clearScheduledRebuild();
            this.clearScheduledViewportRebuild();
        }

        private scheduleRebuild(view: EditorView): void {
            this.clearScheduledRebuild();
            this.rebuildTimer = window.setTimeout(() => {
                this.rebuildTimer = null;
                this.rebuildRequested = true;
                view.dispatch({});
            }, this.rebuildDelayMs);
        }

        private clearScheduledRebuild(): void {
            if (this.rebuildTimer !== null) {
                window.clearTimeout(this.rebuildTimer);
                this.rebuildTimer = null;
            }
        }

        private scheduleViewportRebuild(view: EditorView): void {
            if (this.viewportRebuildTimer === null) {
                this.rebuildDecorations(view);
                this.viewportRebuildTimer = window.setTimeout(() => {
                    this.viewportRebuildTimer = null;
                    if (!this.viewportTrailingRebuildRequested) {
                        return;
                    }

                    this.viewportTrailingRebuildRequested = false;
                    this.viewportRebuildRequested = true;
                    view.dispatch({});
                }, this.viewportRebuildThrottleMs);
                return;
            }

            this.viewportTrailingRebuildRequested = true;
        }

        private clearScheduledViewportRebuild(): void {
            if (this.viewportRebuildTimer !== null) {
                window.clearTimeout(this.viewportRebuildTimer);
                this.viewportRebuildTimer = null;
            }
            this.viewportRebuildRequested = false;
            this.viewportTrailingRebuildRequested = false;
        }

        private rebuildDecorations(view: EditorView): void {
            this.decorations = this.buildDecorations(view);
            this.rebuildTextStyles(view);
        }

        private rebuildTextStyles(view: EditorView): void {
            this.textStyles = view.state.field(editorLivePreviewField)
                ? createTextStyleDecorations(view, getSettings())
                : Decoration.none;
        }

        buildDecorations(view: EditorView): DecorationSet {
            // Check if we're in live preview mode
            const isLivePreview = view.state.field(editorLivePreviewField);
            if (!isLivePreview || !this.pipeline) {
                return new RangeSetBuilder<Decoration>().finish();
            }
            
            const settings = getSettings();
            return this.pipeline.process(view, settings, view.state.facet(renderedTableLines));
        }
    },
    {
        decorations: v => v.decorations,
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
    }
);

export function pandocExtendedMarkdownExtension(
    getSettings: () => PandocExtendedMarkdownSettings, 
    getDocPath: () => string | null,
    getApp?: () => App | undefined,
    getComponent?: () => Component | undefined
): Extension {
    return [
        pandocTableExtension(getSettings, getApp),
        pandocExtendedMarkdownPlugin(getSettings, getDocPath, getApp, getComponent),
        createTextStyleLinkHandlers(getApp),
        fencedDivDragExtension(getSettings)
    ];
}
