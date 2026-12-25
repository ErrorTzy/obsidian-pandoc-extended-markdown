import { matchCustomLabelReferences } from '../lists/customLabels';

import { readInlineChunk } from '../inline/inlineChunks';
import { replaceCitations, replaceExampleReferences, replaceRanges } from '../inline/citations';

/** Tells what the references in a note show. Those without a result stay as they are. */
export interface ReferenceContext {
    getExampleNumber(label: string): number | undefined;
    /** Get the label of an item, which references show in parentheses. */
    getCustomLabel(rawLabel: string): string | null;
    getDivReference(id: string): string | undefined;
}

/**
 * Replace the references in the source of a part of a note which is rendered on its own, so that
 * Reading mode does not know the rest of the note: in panels, hover previews, and table cells.
 */
export function replaceReferences(source: string, references: ReferenceContext): string {
    const getDivReference = (id: string): string | undefined => references.getDivReference(id);
    const numbered = replaceExampleReferences(
        source,
        label => references.getExampleNumber(label),
        id => getDivReference(id) !== undefined
    );
    const labeled = replaceLabelReferences(numbered, rawLabel => references.getCustomLabel(rawLabel));
    return replaceCitations(labeled, getDivReference);
}

/** This also replaces the markers of items, which show the same. */
function replaceLabelReferences(source: string, getLabel: (rawLabel: string) => string | null): string {
    let position = 0;
    const references = matchCustomLabelReferences(source).flatMap(match => {
        const [reference, rawLabel] = match;
        const start = match.index ?? 0;
        while (position < start) {
            position = readInlineChunk(source, position)?.end ?? position + 1;
        }
        const isInChunk = position > start;
        return isInChunk ? [] : [{ start, end: start + reference.length, rawLabel }];
    });
    return replaceRanges(source, references, ({ rawLabel }) => {
        const label = getLabel(rawLabel);
        return label === null ? undefined : `(${label})`;
    });
}
