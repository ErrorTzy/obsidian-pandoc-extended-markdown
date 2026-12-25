import type { ReferenceContext } from '../../../shared/rendering/references';
import type { ProcessingContext } from '../types';

type ReferenceSource = Pick<ProcessingContext, 'exampleLabels' | 'rawToProcessed' | 'fencedDivLabels'> &
    Partial<Pick<ProcessingContext, 'view'>>;

const contextsByView = new WeakMap<object, ReferenceContext>();

/**
 * Get what the references in a hover preview show. An editor keeps one object with its latest
 * labels, so that widgets with the same content stay equal, and existing ones still show the
 * current labels.
 */
export function getReferenceContext(source: ReferenceSource): ReferenceContext {
    const { view, exampleLabels, rawToProcessed, fencedDivLabels } = source;
    const latest = { exampleLabels, rawToProcessed, fencedDivLabels };
    if (!view) {
        return latest;
    }
    const known = contextsByView.get(view);
    if (known) {
        return Object.assign(known, latest);
    }
    contextsByView.set(view, latest);
    return latest;
}
