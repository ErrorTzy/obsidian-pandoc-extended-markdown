/** Styles text in the DOM which Obsidian's Markdown renderer has created. */
import type { InlineSpan } from './inlineSpans';
import type { StyleElements } from './styleElements';
import type { SpanStyle, TextStyle } from './textStyles';

import { CSS_CLASSES } from '../../core/constants';

import { changeManyNodes } from '../utils/documentChanges';
import { findRenderedStyledSpans } from './inlineSpans';
import { createStyleElements } from './styleElements';
import { mayContainStyledAttributes, mayContainStyledText } from './textStyles';

/** The text of brackets which look like styled text, and of their attributes. */
export interface RenderedSpan {
    content: string;
    attributes: string;
}

export interface RenderedStyleOptions {
    /** Return the style of each span, or null for text which only looks like one. */
    resolve?: (spans: RenderedSpan[]) => Array<SpanStyle | null>;
    /** Whether a line is block markup, which the plugin still has to replace. */
    isMarkupLine?: (line: string) => boolean;
}

interface ContentPiece {
    /** A text node, or an element whose content is not searched. */
    node: Text | Element;
    text: string;
    /** The renderer made this link of brackets, which are not in its text. */
    isLinkBracket?: boolean;
}

interface FoundSpan {
    span: InlineSpan;
    run: InlineRun;
}

interface ResolvedSpan extends FoundSpan {
    style: SpanStyle;
}

const OPAQUE_ELEMENTS =
    `code, pre, .math, mjx-container, svg, img, button, .footnote-ref, .${CSS_CLASSES.FENCED_DIV_TITLE}`;
const BLOCK_ELEMENTS =
    'p, div:not(.math), ul, ol, li, dl, dt, dd, blockquote, h1, h2, h3, h4, h5, h6, table, caption, tr, td, th, ' +
    'hr, section, details, summary, figure, figcaption';
const LINK = 'a.internal-link, a.external-link';
/** Stands for an opaque element in the searched text. */
export const OBJECT_REPLACEMENT = '\uFFFC';

/**
 * Style the text of an element. The renderer has already removed backslashes, so
 * an escaped bracket looks like any other unless the source resolves the spans.
 */
export function styleRenderedContent(
    element: HTMLElement,
    styles: readonly TextStyle[],
    { resolve, isMarkupLine = () => false }: RenderedStyleOptions = {}
): void {
    if (!mayContainRenderedSpan(element)) {
        return;
    }
    const found = getInlineRuns(element, resolve !== undefined).flatMap(run => {
        const { text } = run;
        return mayContainStyledText(text)
            ? findRenderedStyledSpans(text, styles)
                .filter(({ from }) => !isMarkupLine(getLineAt(text, from)))
                .map((span): FoundSpan => ({ span, run }))
            : [];
    });
    const resolved = resolve
        ? resolve(found.map(({ span, run: { text } }) => ({
            content: text.slice(span.contentFrom, span.contentTo),
            attributes: text.slice(span.contentTo, span.to)
        })))
        : found.map(({ span }) => span);
    const styled = found.flatMap((span, index): ResolvedSpan[] => {
        const style = resolved[index];
        return style ? [{ ...span, style }] : [];
    });
    if (styled.length === 0) {
        return;
    }
    // The browser updates every range whenever the document changes, so there is only one.
    let range: Range | undefined;
    const getRange = (): Range => range ??= document.createRange();
    changeManyNodes(element, styled.length, () => {
        splitAtDelimiters(styled);
        // Spans are in the order of their start, so that inner ones are now styled first.
        styled.reverse().forEach(span => styleSpan(span, getRange));
    });
}

/** A link with attributes has no brackets, as in the text `Page{.smallcaps}`. */
function mayContainRenderedSpan(element: HTMLElement): boolean {
    const text = element.textContent ?? '';
    return mayContainStyledText(text) ||
        (mayContainStyledAttributes(text) && element.querySelector(LINK) !== null);
}

function getLineAt(text: string, offset: number): string {
    const end = text.indexOf('\n', offset);
    return text.slice(text.lastIndexOf('\n', offset) + 1, end < 0 ? undefined : end);
}

function splitAtDelimiters(spans: readonly FoundSpan[]): void {
    const positions = new Map<InlineRun, Set<number>>();
    for (const { run, span: { from, contentFrom, contentTo, to } } of spans) {
        const cuts = positions.get(run) ?? new Set();
        [from, contentFrom, contentTo, to].forEach(position => cuts.add(position));
        positions.set(run, cuts);
    }
    positions.forEach((cuts, run) => run.split([...cuts].sort((left, right) => left - right)));
}

function styleSpan({ span, run, style }: ResolvedSpan, getRange: () => Range): void {
    const opening = run.getPieces(span.from, span.contentFrom);
    const closing = run.getPieces(span.contentTo, span.to);
    const { outer, inner } = createStyleElements(style);
    const link = opening.find(({ isLinkBracket }) => isLinkBracket)?.node as Element | undefined;
    if (link) {
        // Pandoc prefers a span to a reference, but has no links between notes.
        link.replaceWith(outer);
        inner.append(...link.matches('.internal-link') ? [link] : Array.from(link.childNodes));
    } else {
        wrapBetween(opening[opening.length - 1].node, closing[0].node, { outer, inner }, getRange);
    }
    [...opening, ...closing]
        .filter(({ isLinkBracket }) => !isLinkBracket)
        .forEach(({ node }) => removeWithEmptyParents(node));
}

/** Remove a delimiter, and formatting or a tag which consisted of delimiters only. */
function removeWithEmptyParents(node: Node): void {
    const parent = node.parentNode;
    parent?.removeChild(node);
    if (parent && isElement(parent) && !parent.matches(BLOCK_ELEMENTS) && !parent.hasChildNodes()) {
        removeWithEmptyParents(parent);
    }
}

/** Move everything between two nodes into an element, which takes its place. */
function wrapBetween(
    opening: ChildNode,
    closing: ChildNode,
    { outer, inner }: StyleElements,
    getRange: () => Range
): void {
    if (opening.parentNode === closing.parentNode) {
        // A range counts the nodes before it, which takes long in a paragraph with many.
        opening.after(outer);
        while (outer.nextSibling && outer.nextSibling !== closing) {
            inner.append(outer.nextSibling);
        }
    } else {
        const range = getRange();
        selectBetween(range, opening, closing);
        inner.append(range.extractContents());
        range.insertNode(outer);
    }
}

/** Contain whole elements where possible, as an extracted part leaves an empty rest. */
function selectBetween(range: Range, opening: Node, closing: Node): void {
    range.setStartAfter(opening);
    range.setEndBefore(closing);
    while (range.startContainer !== range.commonAncestorContainer &&
        range.startOffset === range.startContainer.childNodes.length) {
        range.setStartAfter(range.startContainer);
    }
    while (range.endContainer !== range.commonAncestorContainer && range.endOffset === 0) {
        range.setEndBefore(range.endContainer);
    }
}

/** The content of a paragraph, or of another block which contains text. */
class InlineRun {
    readonly text: string;
    /** The index of the piece at each position where the text was split. */
    private readonly indexes = new Map<number, number>();

    constructor(private pieces: ContentPiece[]) {
        this.text = pieces.map(({ text }) => text).join('');
    }

    /** Split the text nodes at ascending positions. */
    split(positions: readonly number[]): void {
        const pieces: ContentPiece[] = [];
        let start = 0;
        let next = 0;
        for (const piece of this.pieces) {
            const end = start + piece.text.length;
            const cuts: number[] = [];
            for (; next < positions.length && positions[next] < end; next++) {
                if (positions[next] > start) {
                    cuts.push(positions[next] - start);
                }
                this.indexes.set(positions[next], pieces.length + cuts.length);
            }
            splitPiece(piece, cuts).forEach(part => pieces.push(part));
            start = end;
        }
        this.pieces = pieces;
    }

    /** Return the pieces between two positions where the text was split. */
    getPieces(from: number, to: number): ContentPiece[] {
        const first = this.indexes.get(from) ?? this.pieces.length;
        let last = first;
        for (let start = from; start < to; last++) {
            start += this.pieces[last].text.length;
        }
        return this.pieces.slice(first, last);
    }
}

function splitPiece(piece: ContentPiece, cuts: readonly number[]): ContentPiece[] {
    const { node, text } = piece;
    if (cuts.length === 0 || !isText(node)) {
        return [piece];
    }
    const parts = [0, ...cuts].map((cut, index) => text.slice(cut, cuts[index]));
    node.data = parts[0];
    let previous = node;
    return parts.map((part, index) => {
        if (index > 0) {
            const added = node.ownerDocument.createTextNode(part);
            previous.after(added);
            previous = added;
        }
        return { node: previous, text: part };
    });
}

function getInlineRuns(element: HTMLElement, includesLinks: boolean): InlineRun[] {
    let run: ContentPiece[] = [];
    const runs = [run];
    const startRun = (): void => {
        run = [];
        runs.push(run);
    };
    const visitChildren = (parent: Node): void => parent.childNodes.forEach(node => {
        if (isText(node)) {
            if (node.data !== '') {
                run.push({ node, text: node.data });
            }
        } else if (!isElement(node)) {
            return;
        } else if (node.matches(BLOCK_ELEMENTS) && !node.matches(OPAQUE_ELEMENTS)) {
            startRun();
            visitChildren(node);
            startRun();
        } else if (node.matches(OPAQUE_ELEMENTS)) {
            run.push({ node, text: OBJECT_REPLACEMENT });
        } else if (includesLinks && node.matches(LINK) && hasAttributesAfter(node)) {
            run.push({ node, text: '[', isLinkBracket: true });
            visitChildren(node);
            run.push({ node, text: ']', isLinkBracket: true });
        } else {
            visitChildren(node);
        }
    });
    visitChildren(element);
    return runs.map(pieces => new InlineRun(pieces));
}

function hasAttributesAfter(node: Node): boolean {
    return node.nextSibling !== null && isText(node.nextSibling) &&
        node.nextSibling.data.startsWith('{');
}

function isText(node: Node): node is Text {
    return node.nodeType === Node.TEXT_NODE;
}

function isElement(node: Node): node is Element {
    return node.nodeType === Node.ELEMENT_NODE;
}
