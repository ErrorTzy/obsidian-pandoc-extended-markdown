import { setTooltip } from 'obsidian';

import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { CitationPart } from '../../../shared/inline/citationReader';
import type { InlineSyntax, InlineTextRun } from '../../pipeline/inline/inlineReplacement';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import { findCitations } from '../../../shared/inline/citations';
import { OrderedRanges } from '../../pipeline/inline/textRanges';
import { isInEmbed } from '../../utils/sectionContent';

/** The references of citations, and other text which replaces a part of them. */
const CITATION_SELECTOR = [CSS_CLASSES.FENCED_DIV_REFERENCE, CSS_CLASSES.FENCED_DIV_CITATION_TEXT]
    .map(name => `.${name}`)
    .join(', ');

/** The citations in the text around a node, as one can begin before the node, or end after it. */
const partsOfRuns = new WeakMap<InlineTextRun, OrderedRanges<CitationPart>>();

/** Citations of fenced divs, as in `@id` and `[see @a; @b, p. 3]`. */
export const divReferences: InlineSyntax = {
    isEnabled: ({ config, divLabels }) =>
        config.enableFencedDivs && config.enableFencedDivExtras && divLabels.size > 0,
    findMatches: ({ text, run, start }, { divLabels }) => {
        const parts = partsOfRuns.get(run) ?? new OrderedRanges(
            findCitations(run.text, key => divLabels.has(key), run).flatMap(citation => citation.parts));
        partsOfRuns.set(run, parts);
        return parts.getInPiece(start, text.length).map(part => ({
            start: part.start,
            end: part.end,
            createNode: () => createCitationPart(part, text.slice(part.start, part.end), divLabels)
        }));
    }
};

function createCitationPart(
    { isStart, key, keys, text }: CitationPart & { isStart: boolean },
    source: string,
    labels: ReadonlyMap<string, FencedDivReference>
): HTMLElement {
    const span = document.createElement('span');
    span.dataset.source = source;
    span.dataset.pandocDivKeys = keys.join(' ');
    if (isStart && key) {
        span.className = CSS_CLASSES.FENCED_DIV_REFERENCE;
        span.dataset.pandocDivRef = key;
        showDivReference(span, labels.get(key));
    } else {
        // The first node with a part shows all of its text.
        span.className = CSS_CLASSES.FENCED_DIV_CITATION_TEXT;
        span.textContent = isStart ? text : '';
    }
    return span;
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
            showDivReference(span, labels.get(label));
        }
    });
}

/** Show the title of a div in a reference to it, and its content in the tooltip. */
function showDivReference(span: HTMLElement, reference: FencedDivReference | undefined): void {
    const text = reference?.referenceText || 'Div';
    if (span.textContent !== text) {
        span.textContent = text;
    }
    if (reference?.content) {
        setTooltip(span, reference.content, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
    }
}
