/** The element with all footnotes, which Obsidian adds after the last block of a note. */
export const FOOTNOTES_SELECTOR = 'section.footnotes';

/** A corrupted text can have thousands of lists in each other. */
const MAX_NESTED_CANDIDATES = 100;

/** Return the elements among a list of nodes. */
export function getElementNodes(nodes: readonly Node[]): HTMLElement[] {
    return nodes.filter((node): node is HTMLElement => node.nodeType === Node.ELEMENT_NODE);
}

/**
 * Find the elements whose text may contain plugin syntax. Each one is read with the text
 * of all elements in it, so those which are nested too deeply are left out.
 */
export function findTextCandidates(root: Element, selector: string): Element[] {
    const depths = new Map<Element, number>();
    return Array.from(root.querySelectorAll(selector)).filter(element => {
        const container = element.parentElement?.closest(selector);
        const depth = (container ? depths.get(container) ?? 0 : 0) + 1;
        depths.set(element, depth);
        return depth <= MAX_NESTED_CANDIDATES;
    });
}
