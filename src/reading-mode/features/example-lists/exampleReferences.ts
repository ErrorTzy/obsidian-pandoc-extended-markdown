import { setTooltip } from 'obsidian';

import type { RenderContext } from '../extended-lists/lineRenderer';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import { formatExampleNumber } from '../../../shared/utils/citations';

/** Create a reference like `(@label)` or `@label`, or return null if no example has the label. */
export function createExampleReference(
    label: string,
    source: string,
    context: RenderContext
): HTMLElement | null {
    const number = context.getExampleNumber?.(label);
    if (number === undefined) {
        return null;
    }
    const span = document.createElement('span');
    span.className = CSS_CLASSES.EXAMPLE_REF;
    span.dataset.exampleRef = label;
    span.dataset.source = source;
    showExample(span, number, context.getExampleContent?.(label));
    return span;
}

/** Update references whose examples have changed, or show their source if there is none anymore. */
export function updateExampleReferences(
    references: readonly HTMLElement[],
    context: RenderContext
): void {
    references.forEach(span => {
        const label = span.dataset.exampleRef ?? '';
        const number = context.getExampleNumber?.(label);
        if (number === undefined) {
            span.replaceWith(span.dataset.source ?? `(@${label})`);
        } else {
            showExample(span, number, context.getExampleContent?.(label));
        }
    });
}

function showExample(span: HTMLElement, number: number, content: string | undefined): void {
    span.textContent = formatExampleNumber(number, span.dataset.source?.startsWith('(') !== false);
    if (content) {
        setTooltip(span, content, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
    } else {
        span.removeAttribute('aria-label');
    }
}
