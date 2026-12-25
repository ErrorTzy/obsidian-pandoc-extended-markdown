import type { DocumentLabels } from '../../../shared/document/documentLabels';

import { CSS_CLASSES } from '../../../core/constants';

/** Finds markers and references, which know their label in the source. */
export const LABEL_SELECTOR = '[data-custom-label]';

/** Create the marker of an item. */
export function createLabelMarker(rawLabel: string, labels: DocumentLabels): HTMLElement {
    const marker = document.createElement('span');
    marker.className = CSS_CLASSES.PANDOC_LIST_MARKER;
    showLabel(marker, rawLabel, labels.getLabel(rawLabel) ?? rawLabel);
    return marker;
}

export function createLabelReference(rawLabel: string, label: string): HTMLElement {
    const reference = document.createElement('span');
    reference.className = CSS_CLASSES.CUSTOM_LABEL_REFERENCE_PROCESSED;
    reference.setAttribute('data-custom-label-ref', label);
    showLabel(reference, rawLabel, label);
    return reference;
}

/** Show the current label of a marker or reference, or its source if there is none anymore. */
export function updateLabelElement(element: HTMLElement, labels: DocumentLabels): void {
    const rawLabel = element.dataset.customLabel ?? '';
    const label = labels.getLabel(rawLabel);
    if (!element.classList.contains(CSS_CLASSES.CUSTOM_LABEL_REFERENCE_PROCESSED)) {
        showLabel(element, rawLabel, label ?? rawLabel);
    } else if (label === null) {
        element.replaceWith(`{::${rawLabel}}`);
    } else {
        element.setAttribute('data-custom-label-ref', label);
        showLabel(element, rawLabel, label);
    }
}

function showLabel(element: HTMLElement, rawLabel: string, label: string): void {
    element.dataset.customLabel = rawLabel;
    element.textContent = `(${label})`;
}
