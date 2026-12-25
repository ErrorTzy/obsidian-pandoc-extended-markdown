import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { DocumentLabels } from '../../../shared/document/documentLabels';
import type { ReadingModeContext } from '../../pipeline/context';

import { replaceInlineSyntax } from '../../pipeline/inline/inlineReplacement';
import { NumberedPreviews, queryOwn } from '../../utils/numberedPreview';
import { readDocumentLabels } from './documentLabels';
import { LABEL_SELECTOR, updateLabelElement } from './labelElements';
import { labelReferences } from './labelReferences';

const previews = new NumberedPreviews<DocumentLabels>({
    canBeIn: text => text.includes('{::'),
    read: readDocumentLabels,
    isSame: (labels, others) => labels.all.length === others.all.length &&
        labels.all.every(({ rawLabel }, index) => rawLabel === others.all[index].rawLabel),
    update: (section, labels, _preview, context) => {
        queryOwn(section, LABEL_SELECTOR).forEach(element => updateLabelElement(element, labels));
        // References to new labels are still text.
        if (section.textContent?.includes('{::')) {
            replaceInlineSyntax({ ...context, labels, element: section }, [labelReferences]);
        }
    }
});

/** Keep the custom labels of a preview up to date, now that Obsidian renders one of its sections. */
export function processLabelSection(context: ReadingModeContext): void {
    const { containerEl } = context.postProcessorContext as ExtendedPostProcessorContext;
    if (containerEl && context.sectionInfo && context.config.enableCustomLabelLists) {
        previews.process(context, containerEl);
    }
}

/** Update custom labels after edits for which Obsidian renders nothing, such as removing an item. */
export function refreshLabelPreviews(app: App, changedFile?: TFile): void {
    previews.refresh(app, changedFile);
}
