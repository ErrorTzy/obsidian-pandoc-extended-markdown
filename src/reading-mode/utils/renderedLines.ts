import { OBJECT_REPLACEMENT } from '../../shared/inline/inlineContent';

/** A line of a paragraph or list item, as Obsidian rendered it. */
export interface RenderedLine {
    text: string;
    nodes: Node[];
    /** What separates the line from the next one. */
    lineBreak: Node[];
}

/** Split inline content into its lines. Elements are kept, even if they have several lines. */
export function readRenderedLines(nodes: readonly Node[]): RenderedLine[] {
    const lines: RenderedLine[] = [createLine()];
    for (const node of nodes) {
        if (node.nodeName === 'BR') {
            lines[lines.length - 1].lineBreak.push(node);
            lines.push(createLine());
        } else if (node.nodeType === Node.TEXT_NODE) {
            addText(node.textContent ?? '', lines);
        } else {
            const line = lines[lines.length - 1];
            line.nodes.push(node);
            line.text += getText(node);
        }
    }
    return lines;
}

/** Get the nodes of some lines, without blank ones at the start and end. */
export function joinRenderedLines(lines: readonly RenderedLine[]): Node[] {
    let start = 0;
    let end = lines.length;
    while (start < end && isBlank(lines[start])) {
        start++;
    }
    while (end > start && isBlank(lines[end - 1])) {
        end--;
    }
    return lines.slice(start, end).flatMap(({ nodes, lineBreak }, index) =>
        start + index < end - 1 ? [...nodes, ...lineBreak] : nodes);
}

/**
 * Get the text of a line as it could be in Markdown. An element at its start, such as code or an
 * escaped character, is no marker of a block, whatever its text is.
 */
export function getLineSource({ nodes, text }: RenderedLine): string {
    return nodes[0]?.nodeType === Node.ELEMENT_NODE ? OBJECT_REPLACEMENT + text : text;
}

export function isBlank({ nodes, text }: RenderedLine): boolean {
    return text.trim() === '' && nodes.every(({ nodeType }) => nodeType !== Node.ELEMENT_NODE);
}

function getText(node: Node): string {
    return node.nodeName === 'BR' ? '\n'
        : node.nodeType === Node.TEXT_NODE ? node.textContent ?? ''
            : Array.from(node.childNodes, getText).join('');
}

function addText(text: string, lines: RenderedLine[]): void {
    text.split('\n').forEach((part, index) => {
        const previous = lines[lines.length - 2];
        const isStart = lines[lines.length - 1].nodes.length === 0;
        if (index === 1 && isStart && previous?.lineBreak.length === 1 &&
            previous.lineBreak[0].nodeName === 'BR') {
            // Obsidian adds the line break of the source after the one which is shown.
            previous.lineBreak.push(document.createTextNode('\n'));
        } else if (index > 0) {
            lines[lines.length - 1].lineBreak.push(document.createTextNode('\n'));
            lines.push(createLine());
        }
        if (part) {
            const line = lines[lines.length - 1];
            line.nodes.push(document.createTextNode(part));
            line.text += part;
        }
    });
}

function createLine(): RenderedLine {
    return { text: '', nodes: [], lineBreak: [] };
}
