import { App, View } from 'obsidian';

import type { ExtendedPostProcessorContext, ExtendedPreviewMode } from '../../../shared/types/obsidian-extended';
import type { ReadingModeContext } from '../../pipeline/types';
import type { SectionProcessor } from './regionRenderer';

import { mayContainStaticTables, processStaticDocument } from './staticTables';
import { TablePreview } from './tablePreview';
import { hasTableSyntax } from './tableSource';

const previews = new WeakMap<HTMLElement, TablePreview>();

/**
 * Process what Obsidian rendered, after replacing the tables in it. Tables come
 * first, as the lines of a table are not the Markdown which Obsidian took them for.
 */
export function processWithTables(
    context: ReadingModeContext,
    runPipeline: SectionProcessor
): Promise<void> | void {
    if (!context.app || !hasTableSyntax(context.config)) {
        runPipeline(context);
        return;
    }
    if (context.sectionInfo) {
        return getPreview(context, runPipeline).process(context);
    }
    if (mayContainStaticTables(context)) {
        return processStaticDocument(context, runPipeline);
    }
    runPipeline(context);
}

/**
 * Update tables after edits which Obsidian does not render, as it reuses sections
 * with the same HTML. Moving a column border, for example, only changes a rule.
 */
export function refreshTablePreviews(app: App): void {
    app.workspace.getLeavesOfType('markdown').forEach(({ view }) => {
        const { previewMode } = view as View & { previewMode?: ExtendedPreviewMode };
        previewMode?.containerEl?.querySelectorAll<HTMLElement>('.markdown-preview-section')
            .forEach(container => {
                const preview = previews.get(container);
                if (!preview) {
                    return;
                }
                if (previewMode.renderer?.onRendered) {
                    previewMode.renderer.onRendered(() => preview.refresh());
                } else {
                    preview.refresh();
                }
            });
    });
}

/** Sections share a preview through their container, which they join after this call. */
function getPreview(
    { element, postProcessorContext }: ReadingModeContext,
    runPipeline: SectionProcessor
): TablePreview {
    const container = (postProcessorContext as ExtendedPostProcessorContext).containerEl ?? element;
    let preview = previews.get(container);
    if (!preview) {
        preview = new TablePreview(runPipeline);
        previews.set(container, preview);
    }
    return preview;
}
