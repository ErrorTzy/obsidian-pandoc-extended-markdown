import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { ReadingModeContext } from '../../pipeline/types';

import { CSS_CLASSES } from '../../../core/constants';
import {
    FencedDivReferenceInlineProcessor,
    showFencedDivReference
} from '../../pipeline/inline/fencedDivReferenceInlineProcessor';
import { processInlineTextNodes } from '../../pipeline/inline/textReplacementEngine';
import { isInEmbed } from '../../utils/sectionContent';

/** The references of citations, and other text which replaces a part of them. */
const CITATION_SELECTOR = [CSS_CLASSES.FENCED_DIV_REFERENCE, CSS_CLASSES.FENCED_DIV_CITATION_TEXT]
    .map(name => `.${name}`)
    .join(', ');

/** Show the references of an element which were text until now. */
export function showDivReferences(context: ReadingModeContext): void {
    processInlineTextNodes(context.element, context, [new FencedDivReferenceInlineProcessor()]);
}

/** Show the current titles of the divs which an element refers to, or the source of references. */
export function updateDivReferences(
    element: HTMLElement,
    labels: ReadonlyMap<string, FencedDivReference>
): void {
    element.querySelectorAll<HTMLElement>(CITATION_SELECTOR).forEach(span => {
        // An embedded note has its own labels.
        if (isInEmbed(span, element)) {
            return;
        }
        const label = span.dataset.pandocDivRef ?? '';
        const keys = span.dataset.pandocDivKeys?.split(' ') ?? [label];
        if (!keys.every(key => labels.has(key))) {
            span.replaceWith(span.dataset.source ?? `@${label}`);
        } else if (label) {
            showFencedDivReference(span, labels.get(label));
        }
    });
}
