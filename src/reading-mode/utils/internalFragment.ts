const INTERNAL_MARKDOWN_FRAGMENT_ATTRIBUTE = 'data-pem-internal-markdown-fragment';

/** Return whether an Obsidian postprocessor target belongs to our own fragment render. */
export function isInternalMarkdownFragment(element: Element): boolean {
    return element.closest(`[${INTERNAL_MARKDOWN_FRAGMENT_ATTRIBUTE}]`) !== null;
}

export function markInternalMarkdownFragment(element: HTMLElement): void {
    element.setAttribute(INTERNAL_MARKDOWN_FRAGMENT_ATTRIBUTE, '');
}

export function createInternalFragmentTarget(): HTMLElement {
    const element = document.createElement('div');
    markInternalMarkdownFragment(element);
    return element;
}
