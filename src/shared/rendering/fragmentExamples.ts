import type { DocumentExamples, NumberedExample } from '../document/documentExamples';

/** The examples which a part of a document can have, and refer to. */
export interface FragmentExamples {
    document: DocumentExamples;
    /** Those which the fragment itself has. */
    own: readonly NumberedExample[];
}

const fragments = new WeakMap<Element, FragmentExamples>();

/** Create an element for Markdown of a document, whose examples cannot be counted there. */
export function createExampleFragment(examples: FragmentExamples): HTMLElement {
    const element = document.createElement('div');
    fragments.set(element, examples);
    return element;
}

/** Find the examples of the fragment which an element is in. A note embedded in it has its own. */
export function findFragmentExamples(element: Element): FragmentExamples | null {
    for (let current: Element | null = element; current && !current.matches('.internal-embed');
        current = current.parentElement) {
        const examples = fragments.get(current);
        if (examples) {
            return examples;
        }
    }
    return null;
}
