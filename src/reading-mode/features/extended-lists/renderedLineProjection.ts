import {
    ExampleListData,
    FancyListData,
    HashListData,
    ParsedLine
} from './lineParser';
import { appendMathContent } from './mathContentRenderer';

interface DomBoundary {
    container: Node;
    offset: number;
    /** The child node at the offset, which takes long to find for each of many lines. */
    next: Node | null;
}

interface LogicalLine {
    start: DomBoundary;
    end: DomBoundary;
}

export interface ProjectedLine extends LogicalLine {
    line: ParsedLine;
    prefixLength: number;
}

export function projectRenderedLines(
    element: Element,
    entries: Array<{ line: string; index: number }>,
    parsedLines: ParsedLine[],
    firstListLine: number
): ProjectedLine[] | null {
    const boundaries = getRenderedLineBoundaries(element);
    const projected: ProjectedLine[] = [];

    for (let index = firstListLine; index < parsedLines.length; index++) {
        const entry = entries[index];
        const boundary = boundaries[entry.index];
        if (!boundary) {
            return null;
        }

        const line = parsedLines[index];
        const prefix = entry.line.slice(0, entry.line.length - getListItemContent(line).length);
        const preview = readLineContent(boundary, false);
        const previewText = preview.textContent ?? '';
        if (!prefix || !previewText.startsWith(prefix) ||
            (!previewText.slice(prefix.length).trim() && !preview.querySelector('*:not(br)'))) {
            return null;
        }

        projected.push({ line, ...boundary, prefixLength: prefix.length });
    }

    return projected;
}

export function getLogicalLineBoundary(element: Element, lineIndex: number): DomBoundary | null {
    if (lineIndex <= 0) {
        return { container: element, offset: 0, next: element.firstChild };
    }

    return getRenderedLineBoundaries(element)[lineIndex - 1]?.end ?? null;
}

export function extractRenderedLineContent(projected: ProjectedLine[]): Map<ParsedLine, DocumentFragment> {
    const contents = new Map<ParsedLine, DocumentFragment>();
    // Later extraction cannot shift the DOM offsets of earlier lines.
    for (let index = projected.length - 1; index >= 0; index--) {
        const { line, prefixLength } = projected[index];
        const fragment = readLineContent(projected[index], true);
        removeFirstTextPrefix(fragment, prefixLength);
        renderUnprocessedMath(fragment);
        contents.set(line, fragment);
    }
    return contents;
}

export function getListItemContent(parsedLine: ParsedLine): string {
    if (parsedLine.type === 'hash') {
        return (parsedLine.metadata as HashListData).content;
    }
    if (parsedLine.type === 'fancy') {
        return (parsedLine.metadata as FancyListData).content;
    }
    if (parsedLine.type === 'example') {
        return (parsedLine.metadata as ExampleListData).content;
    }
    return parsedLine.content;
}

function getRenderedLineBoundaries(element: Element): LogicalLine[] {
    const lines: LogicalLine[] = [];
    let start: DomBoundary = { container: element, offset: 0, next: element.firstChild };

    const visit = (node: Node, offset: number): void => {
        if (node.nodeName === 'BR' && node.parentNode) {
            lines.push({ start, end: { container: node.parentNode, offset, next: node } });
            start = { container: node.parentNode, offset: offset + 1, next: node.nextSibling };
        } else if (node.nodeType === Node.TEXT_NODE) {
            const value = node.textContent ?? '';
            for (let end = value.indexOf('\n'); end >= 0; end = value.indexOf('\n', end + 1)) {
                lines.push({ start, end: { container: node, offset: end, next: null } });
                start = { container: node, offset: end + 1, next: null };
            }
        } else if (node.nodeType === Node.ELEMENT_NODE &&
            node.nodeName !== 'CODE' && node.nodeName !== 'PRE') {
            node.childNodes.forEach(visit);
        }
    };

    element.childNodes.forEach(visit);
    lines.push({
        start,
        end: { container: element, offset: element.childNodes.length, next: null }
    });
    return lines;
}

/** Copy the content of a line, or take it out of the document. */
function readLineContent({ start, end }: LogicalLine, takesContent: boolean): DocumentFragment {
    const parent = isText(start.container) ? start.container.parentNode : start.container;
    if (parent !== (isText(end.container) ? end.container.parentNode : end.container)) {
        return readFormattedLineContent({ start, end }, takesContent);
    }

    const content = document.createDocumentFragment();
    const readText = (text: Text, from: number, to: number): void => {
        content.append(text.data.slice(from, to));
        if (takesContent) {
            text.deleteData(from, to - from);
        }
    };
    if (isText(start.container)) {
        const endsInText = start.container === end.container;
        readText(start.container, start.offset, endsInText ? end.offset : start.container.length);
        if (endsInText) {
            return content;
        }
    }
    let node = isText(start.container) ? start.container.nextSibling : start.next;
    const lineEnd = isText(end.container) ? end.container : end.next;
    while (node && node !== lineEnd) {
        const { nextSibling } = node;
        content.appendChild(takesContent ? node : node.cloneNode(true));
        node = nextSibling;
    }
    if (isText(end.container)) {
        readText(end.container, 0, end.offset);
    }
    return content;
}

/** There is only one, as a browser updates every range with each change of the document. */
let lineRange: Range | undefined;

/** Read a line which starts or ends within formatting. A range has to count all nodes before it. */
function readFormattedLineContent(
    { start, end }: LogicalLine,
    takesContent: boolean
): DocumentFragment {
    lineRange ??= document.createRange();
    lineRange.setStart(start.container, start.offset);
    lineRange.setEnd(end.container, end.offset);
    const content = takesContent ? lineRange.extractContents() : lineRange.cloneContents();
    // Let go of the line, which may not be in the document anymore.
    lineRange.setStart(document, 0);
    lineRange.collapse(true);
    return content;
}

function isText(node: Node): node is Text {
    return node.nodeType === Node.TEXT_NODE;
}

function removeFirstTextPrefix(fragment: DocumentFragment, length: number): void {
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
    let remaining = length;
    while (remaining > 0 && walker.nextNode()) {
        const node = walker.currentNode as Text;
        const removed = Math.min(remaining, node.length);
        node.deleteData(0, removed);
        remaining -= removed;
    }
}

function renderUnprocessedMath(fragment: DocumentFragment): void {
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
    const candidates: Text[] = [];
    while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.textContent?.includes('$') &&
            !node.parentElement?.closest('code, pre, .math, .cm-math, mjx-container')) {
            candidates.push(node);
        }
    }

    candidates.forEach(node => {
        const container = document.createElement('span');
        if (appendMathContent(container, node.textContent ?? '', text => {
            container.appendChild(document.createTextNode(text));
        })) {
            node.replaceWith(...Array.from(container.childNodes));
        }
    });
}
