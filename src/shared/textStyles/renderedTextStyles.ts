/** Styles text in the DOM which Obsidian's Markdown renderer has created. */
import type { InlineSpan } from './inlineSpans';
import type { SpanStyle, TextStyle } from './textStyles';

import { CSS_CLASSES } from '../../core/constants';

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
    pieces: ContentPiece[];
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
    const found = getInlineRuns(element, resolve !== undefined).flatMap(pieces => {
        const text = getText(pieces);
        return mayContainStyledText(text)
            ? findRenderedStyledSpans(text, styles)
                .filter(({ from }) => !isMarkupLine(getLineAt(text, from)))
                .map((span): FoundSpan => ({ span, pieces }))
            : [];
    });
    const resolved = resolve
        ? resolve(found.map(({ span, pieces }) => {
            const text = getText(pieces);
            return {
                content: text.slice(span.contentFrom, span.contentTo),
                attributes: text.slice(span.contentTo, span.to)
            };
        }))
        : found.map(({ span }) => span);
    // Spans are in the order of their start, so that inner ones are now styled first.
    for (let index = found.length - 1; index >= 0; index--) {
        const style = resolved[index];
        if (style) {
            styleSpan(found[index], style);
        }
    }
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

function getText(pieces: readonly ContentPiece[]): string {
    return pieces.map(({ text }) => text).join('');
}

function styleSpan({ span, pieces }: FoundSpan, style: SpanStyle): void {
    const opening = takePieces(pieces, span.from, span.contentFrom);
    const closing = takePieces(pieces, span.contentTo, span.to);
    const { outer, inner } = createStyleElements(style);
    const link = opening.find(({ isLinkBracket }) => isLinkBracket)?.node as Element | undefined;
    if (link) {
        // Pandoc prefers a span to a reference, but has no links between notes.
        link.replaceWith(outer);
        inner.append(...link.matches('.internal-link') ? [link] : Array.from(link.childNodes));
    } else {
        const content = createRangeBetween(opening[opening.length - 1].node, closing[0].node);
        inner.append(content.extractContents());
        content.insertNode(outer);
    }
    [...opening, ...closing]
        .filter(({ isLinkBracket }) => !isLinkBracket)
        .forEach(({ node }) => removeWithEmptyParents(node));
}

/** Return the pieces in a range of the text, after splitting those at its ends. */
function takePieces(pieces: ContentPiece[], from: number, to: number): ContentPiece[] {
    const taken: ContentPiece[] = [];
    let start = 0;
    for (let index = 0; index < pieces.length && start < to; index++) {
        const piece = pieces[index];
        const end = start + piece.text.length;
        const cut = [from, to].find(position => position > start && position < end);
        if (cut !== undefined && isText(piece.node)) {
            const node = piece.node.splitText(cut - start);
            pieces.splice(index + 1, 0, { node, text: node.data });
            piece.text = piece.node.data;
        }
        if (start >= from && piece.text.length > 0) {
            taken.push(piece);
        }
        start += piece.text.length;
    }
    return taken;
}

/** Remove a delimiter, and formatting or a tag which consisted of delimiters only. */
function removeWithEmptyParents(node: Node): void {
    const parent = node.parentNode;
    parent?.removeChild(node);
    if (parent && isElement(parent) && !parent.matches(BLOCK_ELEMENTS) && !parent.hasChildNodes()) {
        removeWithEmptyParents(parent);
    }
}

/** Contain whole elements where possible, as an extracted part leaves an empty rest. */
function createRangeBetween(opening: Node, closing: Node): Range {
    const range = document.createRange();
    range.setStartAfter(opening);
    range.setEndBefore(closing);
    while (range.startContainer !== range.commonAncestorContainer &&
        range.startOffset === range.startContainer.childNodes.length) {
        range.setStartAfter(range.startContainer);
    }
    while (range.endContainer !== range.commonAncestorContainer && range.endOffset === 0) {
        range.setEndBefore(range.endContainer);
    }
    return range;
}

/** Get the content of every paragraph, or other block which contains text. */
function getInlineRuns(element: HTMLElement, includesLinks: boolean): ContentPiece[][] {
    let run: ContentPiece[] = [];
    const runs = [run];
    const startRun = (): void => {
        run = [];
        runs.push(run);
    };
    const visitChildren = (parent: Node): void => parent.childNodes.forEach(node => {
        if (isText(node)) {
            run.push({ node, text: node.data });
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
    return runs;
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
