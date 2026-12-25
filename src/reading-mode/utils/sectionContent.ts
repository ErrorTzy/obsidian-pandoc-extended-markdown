/**
 * The content of sections, which another section can show. Obsidian puts the element of a section
 * back in its place whenever it updates a note, and only renders sections whose HTML has changed.
 * So a fenced div takes what is in a section, but neither its element nor its connection to it.
 */

/** Obsidian's attribute for the line of a list item or checkbox, from the start of its section. */
export const LINE_ATTRIBUTE = 'data-line';

/** Comments in front of the content of a section, which ends with the next one or their parent. */
const markedSections = new WeakMap<Node, HTMLElement>();
const markers = new WeakMap<HTMLElement, Comment>();
/** The first of these comments for each section, of which each part can have one. */
const firstMarkers = new WeakMap<HTMLElement, Comment>();
/** What took the place of nodes in the content of a section. */
const replacements = new WeakMap<Node, Node>();
/** Elements which have had such a comment. */
const targets = new WeakSet<Element>();

/** Get what is shown of a section, wherever it is. */
export function getSectionContent(section: HTMLElement): ChildNode[] {
    const marker = getMarker(section);
    return marker ? getContentAfter(marker) : Array.from(section.childNodes);
}

/** Show something else for a section, in the same place. */
export function replaceSectionContent(section: HTMLElement, content: readonly Node[]): void {
    const marker = getMarker(section);
    if (marker) {
        getContentAfter(marker).forEach(node => node.remove());
        marker.after(...content);
    } else {
        section.replaceChildren(...content);
    }
}

/** Replace a node wherever it is shown. Who remembers it gets the new one with `getCurrentNode()`. */
export function replaceContentNode(node: ChildNode, replacement: Node): void {
    node.replaceWith(replacement);
    replacements.set(node, replacement);
}

export function getCurrentNode(node: Node): Node {
    let current = node;
    for (let next = replacements.get(node); next; next = replacements.get(next)) {
        current = next;
    }
    return current;
}

/** Whether something else than the section shows its content. */
export function isMoved(section: HTMLElement): boolean {
    return getMarker(section) !== null;
}

/** Get the element which the content of a section was moved into, or the first part of it. */
export function getContentTarget(section: HTMLElement): HTMLElement | null {
    return (getMarker(section) ?? firstMarkers.get(section))?.parentElement ?? null;
}

/** Get the first element of what another element shows of a section. */
export function getMovedContentStart(section: HTMLElement): HTMLElement | null {
    return (firstMarkers.get(section)?.nextElementSibling ?? null) as HTMLElement | null;
}

/** Show the content of a section at the end of another element. */
export function moveSectionContent(section: HTMLElement, target: HTMLElement): void {
    const content = getSectionContent(section);
    markers.get(section)?.remove();
    markers.set(section, markSection(section, target));
    target.append(...content);
}

/** Show the content of a section in its own element again, unless that has another one by now. */
export function returnSectionContent(section: HTMLElement): void {
    const marker = markers.get(section);
    if (!marker) {
        return;
    }
    const content = getContentAfter(marker);
    marker.remove();
    markers.delete(section);
    if (section.hasChildNodes()) {
        content.forEach(node => node.remove());
    } else {
        section.append(...content);
    }
}

/** Remember that what follows in an element comes from a section. */
export function markSection(section: HTMLElement, target: HTMLElement): Comment {
    const marker = document.createComment('');
    markedSections.set(marker, section);
    if (!firstMarkers.get(section)?.parentNode) {
        firstMarkers.set(section, marker);
    }
    targets.add(target);
    target.append(marker);
    return marker;
}

/** Find the section which an element comes from, even if another one shows it. */
export function findSourceSection(
    element: HTMLElement,
    isSection: (element: HTMLElement) => boolean
): HTMLElement | null {
    for (let current: HTMLElement | null = element; current; current = current.parentElement) {
        if (isSection(current)) {
            return current;
        }
        const section = targets.has(current.parentElement as Element) ? getSectionBefore(current) : null;
        if (section && isSection(section)) {
            return section;
        }
    }
    return null;
}

/** Whether an element is in a note which is embedded in the content of another element. */
export function isInEmbed(element: Element, root: Element): boolean {
    const embed = element.closest('.internal-embed');
    return embed !== null && root.contains(embed);
}

/** Get the elements whose line is relative to the one of their section, such as checkboxes. */
export function getLineElements(nodes: readonly Node[]): HTMLElement[] {
    return nodes.filter(isElement).flatMap(root =>
        [root, ...Array.from(root.querySelectorAll<HTMLElement>(`[${LINE_ATTRIBUTE}]`))]
            .filter(element => element.hasAttribute(LINE_ATTRIBUTE) && !isInEmbed(element, root)));
}

export function shiftLines(elements: readonly HTMLElement[], lineCount: number): void {
    if (lineCount === 0) {
        return;
    }
    elements.forEach(element => {
        const line = Number(element.getAttribute(LINE_ATTRIBUTE));
        element.setAttribute(LINE_ATTRIBUTE, String(line + lineCount));
    });
}

/** Get the comment before the content of a section. Its own nodes are newer than moved ones. */
function getMarker(section: HTMLElement): Comment | null {
    const marker = markers.get(section);
    return marker?.parentNode && !section.hasChildNodes() ? marker : null;
}

function getContentAfter(marker: Comment): ChildNode[] {
    const content: ChildNode[] = [];
    for (let node = marker.nextSibling; node && !markedSections.has(node); node = node.nextSibling) {
        content.push(node);
    }
    return content;
}

function getSectionBefore(element: Element): HTMLElement | null {
    for (let node = element.previousSibling; node; node = node.previousSibling) {
        const section = markedSections.get(node);
        if (section) {
            return section;
        }
    }
    return null;
}

function isElement(node: Node): node is HTMLElement {
    return node.nodeType === Node.ELEMENT_NODE;
}
