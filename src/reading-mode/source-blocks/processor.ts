import { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../shared/types/obsidian-extended';
import type { ReadingModeContext } from '../pipeline/context';

import { processElement } from '../pipeline/elementPipeline';
import { isStaticDocument } from '../pipeline/shownSource';
import { refreshPreviews } from '../utils/previewRefresh';
import { processDivSection } from '../features/fenced-divs/divPreviews';
import { processStaticDocument } from './staticDocument';
import { BlockPreview } from './blockPreview';

const previews = new WeakMap<HTMLElement, BlockPreview>();

/**
 * Process what Obsidian rendered, after replacing the blocks in it which are rendered from the
 * source. These come first, as their lines are not the Markdown which Obsidian took them for.
 */
export function processWithBlocks(context: ReadingModeContext): Promise<void> | void {
    if (context.sectionInfo) {
        // A block replaces the pipeline for its sections, which can be in a fenced div too.
        processDivSection(context);
        return getPreview(context).process(context);
    }
    if (isStaticDocument(context)) {
        return processStaticDocument(context);
    }
    processElement(context);
}

/**
 * Update blocks after edits which Obsidian does not render, as it reuses sections
 * with the same HTML. Moving the border of a column, for example, only changes a rule.
 * Only the previews of the changed file are updated if one is given.
 */
export function refreshBlockPreviews(app: App, changedFile?: TFile): void {
    refreshPreviews(app, previews, changedFile);
}

/** Sections share a preview through their container, which they join after this call. */
function getPreview({ element, postProcessorContext }: ReadingModeContext): BlockPreview {
    const container = (postProcessorContext as ExtendedPostProcessorContext).containerEl ?? element;
    let preview = previews.get(container);
    if (!preview) {
        preview = new BlockPreview(container);
        previews.set(container, preview);
    }
    return preview;
}
