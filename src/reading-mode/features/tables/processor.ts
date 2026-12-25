import { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { ReadingModeContext } from '../../pipeline/context';

import { processElement } from '../../pipeline/elementPipeline';
import { isStaticDocument } from '../../pipeline/shownSource';
import { refreshPreviews } from '../../utils/previewRefresh';
import { processDivSection } from '../fenced-divs/divPreviews';
import { processStaticDocument } from './staticTables';
import { TablePreview } from './tablePreview';

const previews = new WeakMap<HTMLElement, TablePreview>();

/**
 * Process what Obsidian rendered, after replacing the tables in it. Tables come
 * first, as the lines of a table are not the Markdown which Obsidian took them for.
 */
export function processWithTables(context: ReadingModeContext): Promise<void> | void {
    if (context.sectionInfo) {
        // Tables replace the pipeline for their sections, which can be in a fenced div too.
        processDivSection(context);
        return getPreview(context).process(context);
    }
    if (isStaticDocument(context)) {
        return processStaticDocument(context);
    }
    processElement(context);
}

/**
 * Update tables after edits which Obsidian does not render, as it reuses sections
 * with the same HTML. Moving a column border, for example, only changes a rule.
 * Only the previews of the changed file are updated if one is given.
 */
export function refreshTablePreviews(app: App, changedFile?: TFile): void {
    refreshPreviews(app, previews, changedFile);
}

/** Sections share a preview through their container, which they join after this call. */
function getPreview({ element, postProcessorContext }: ReadingModeContext): TablePreview {
    const container = (postProcessorContext as ExtendedPostProcessorContext).containerEl ?? element;
    let preview = previews.get(container);
    if (!preview) {
        preview = new TablePreview(container);
        previews.set(container, preview);
    }
    return preview;
}
