import type { FencedDivReference } from '../types/fencedDivTypes';

import { ListPatterns } from '../patterns';

import { replaceCitations, replaceExampleReferences } from '../utils/citations';

/** What the references in a note show. */
export interface ReferenceContext {
    exampleLabels?: Map<string, number>;
    rawToProcessed?: Map<string, string>;
    fencedDivLabels?: Map<string, FencedDivReference>;
}

/**
 * Replace the references in the source of a part of a note which is rendered on its own, so that
 * Reading mode does not know the rest of the note: in panels, hover previews, and table cells.
 */
export function replaceReferences(source: string, references: ReferenceContext): string {
    const { exampleLabels, rawToProcessed, fencedDivLabels } = references;
    let text = source;
    if (exampleLabels) {
        text = replaceExampleReferences(
            text, label => exampleLabels.get(label), key => fencedDivLabels?.has(key) ?? false);
    }
    if (rawToProcessed) {
        text = ListPatterns.replaceCustomLabelReferences(
            text, (match, label) => rawToProcessed.get(label) ?? match);
    }
    return fencedDivLabels
        ? replaceCitations(text, key => fencedDivLabels.get(key)?.referenceText)
        : text;
}
