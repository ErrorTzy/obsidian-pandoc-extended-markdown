import { ProcessingContext } from '../../live-preview/pipeline/types';

export interface ReferenceContext {
    exampleLabels: Map<string, number>;
    exampleContent: Map<string, string>;
    customLabels: Map<string, string>;
    rawToProcessed: Map<string, string>;
}

const contextsByView = new WeakMap<object, ReferenceContext>();

/**
 * Build a reference context object from the processing context
 * This is commonly used by inline processors that need reference information.
 * An editor keeps one object with its latest labels, so that widgets with the same content
 * stay equal, and existing ones still show the current labels.
 * @param context The processing context containing reference maps
 * @returns An object containing all reference context data
 */
export function buildReferenceContext(context: ProcessingContext): ReferenceContext {
    const latest = {
        exampleLabels: context.exampleLabels,
        exampleContent: context.exampleContent,
        customLabels: context.customLabels,
        rawToProcessed: context.rawToProcessed
    };
    if (!context.view) {
        return latest;
    }

    const known = contextsByView.get(context.view);
    if (known) {
        return Object.assign(known, latest);
    }
    contextsByView.set(context.view, latest);
    return latest;
}

/**
 * Check if a reference context has valid data
 * @param referenceContext The reference context to check
 * @returns True if the context has at least some reference data
 */
export function hasReferenceData(referenceContext: ReferenceContext): boolean {
    return !!(
        (referenceContext.exampleLabels && referenceContext.exampleLabels.size > 0) ||
        (referenceContext.exampleContent && referenceContext.exampleContent.size > 0) ||
        (referenceContext.customLabels && referenceContext.customLabels.size > 0) ||
        (referenceContext.rawToProcessed && referenceContext.rawToProcessed.size > 0)
    );
}
