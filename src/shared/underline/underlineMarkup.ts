/** Shows underlined text where Obsidian's Markdown renderer creates the content. */
import type { PandocBlockOptions } from '../tables/blockWalker';
import type { InlineSpan } from './inlineSpans';

import { CSS_CLASSES } from '../../core/constants';

import { findDocumentSpans } from './documentSpans';
import { findInlineSpans, findRenderedUnderlines, mayContainUnderline } from './inlineSpans';

interface Replacement {
    from: number;
    to: number;
    text: string;
}

interface ContentPiece {
    /** A text node, or an element whose content is not searched. */
    node: Text | Element;
    from: number;
    to: number;
}

const OPENING_TAG = `<u class="${CSS_CLASSES.UNDERLINE}">`;
const CLOSING_TAG = '</u>';
const OPAQUE_ELEMENTS = 'code, pre, .math, mjx-container, svg, img, button';
/** Stands for an opaque element in the searched text. */
const OBJECT_REPLACEMENT = '\uFFFC';

/** Write the underlined text of a paragraph as HTML, which Markdown can contain. */
export function renderInlineUnderlines(source: string): string {
    return applyReplacements(source, findInlineSpans(source)
        .filter(({ kind }) => kind === 'underline')
        .flatMap(({ from, contentFrom, contentTo, to }) => [
            { from, to: contentFrom, text: OPENING_TAG },
            { from: contentTo, to, text: CLOSING_TAG }
        ]));
}

/** Write the underlined text of a sequence of blocks as HTML. */
export function renderBlockUnderlines(source: string, options: PandocBlockOptions): string {
    if (!mayContainUnderline(source)) {
        return source;
    }
    return applyReplacements(source, findDocumentSpans(source.split('\n'), options)
        .filter(({ kind }) => kind === 'underline')
        .flatMap(({ opening, closing }) => [
            ...opening.map((range, index) => ({
                ...range,
                text: index === opening.length - 1 ? OPENING_TAG : ''
            })),
            ...closing.map((range, index) => ({
                ...range,
                text: index === 0 ? CLOSING_TAG : ''
            }))
        ]));
}

function applyReplacements(source: string, replacements: Replacement[]): string {
    let result = '';
    let position = 0;
    for (const { from, to, text } of replacements.sort((left, right) => left.from - right.from)) {
        result += source.slice(position, from) + text;
        position = to;
    }
    return result + source.slice(position);
}

/** Add plain text to an element, with its underlined parts in their own elements. */
export function appendUnderlinedText(element: HTMLElement, source: string): void {
    const underlines = findInlineSpans(source).filter(({ kind }) => kind === 'underline');
    let position = 0;
    for (const { from, contentFrom, contentTo, to } of underlines) {
        // Nested spans were added with the one around them.
        if (from < position) {
            continue;
        }
        element.append(source.slice(position, from));
        const underline = createUnderline();
        appendUnderlinedText(underline, source.slice(contentFrom, contentTo));
        element.append(underline);
        position = to;
    }
    element.append(source.slice(position));
}

function createUnderline(): HTMLElement {
    const underline = document.createElement('u');
    underline.className = CSS_CLASSES.UNDERLINE;
    return underline;
}

/**
 * Underline text in rendered content whose source is not available. The renderer
 * has already removed backslashes, so an escaped bracket looks like any other.
 */
export function underlineRenderedContent(element: HTMLElement): void {
    // Every change replaces nodes, so spans are applied one by one, inner ones first.
    for (;;) {
        const pieces = getContentPieces(element);
        const text = pieces.map(({ node }) =>
            isText(node) ? node.data : OBJECT_REPLACEMENT).join('');
        const span = findRenderedUnderlines(text).pop();
        if (!span) {
            return;
        }
        underlineSpan(span, pieces);
    }
}

function underlineSpan(span: InlineSpan, pieces: ContentPiece[]): void {
    const opening = createRange(pieces, span.from, span.contentFrom);
    const content = createRange(pieces, span.contentFrom, span.contentTo);
    const closing = createRange(pieces, span.contentTo, span.to);
    // From the end, as a change moves the ranges which start at the same position.
    closing.deleteContents();
    if (span.contentFrom < span.contentTo) {
        const underline = createUnderline();
        underline.appendChild(content.extractContents());
        content.insertNode(underline);
    }
    opening.deleteContents();
}

function getContentPieces(element: HTMLElement): ContentPiece[] {
    const pieces: ContentPiece[] = [];
    let offset = 0;
    const addPiece = (node: Text | Element, length: number): void => {
        pieces.push({ node, from: offset, to: offset + length });
        offset += length;
    };
    const visitChildren = (parent: Node): void => parent.childNodes.forEach(node => {
        if (isText(node)) {
            addPiece(node, node.data.length);
        } else if (isElement(node) && node.matches(OPAQUE_ELEMENTS)) {
            addPiece(node, OBJECT_REPLACEMENT.length);
        } else {
            visitChildren(node);
        }
    });
    visitChildren(element);
    return pieces;
}

function createRange(pieces: ContentPiece[], from: number, to: number): Range {
    const range = document.createRange();
    const lastPiece = pieces[pieces.length - 1];
    const first = pieces.find(piece => from < piece.to) ?? lastPiece;
    const last = pieces.find(piece => to <= piece.to) ?? lastPiece;
    if (isText(first.node)) {
        range.setStart(first.node, from - first.from);
    } else {
        range.setStartBefore(first.node);
    }
    if (isText(last.node)) {
        range.setEnd(last.node, to - last.from);
    } else {
        range.setEndAfter(last.node);
    }
    return range;
}

function isText(node: Node): node is Text {
    return node.nodeType === Node.TEXT_NODE;
}

function isElement(node: Node): node is Element {
    return node.nodeType === Node.ELEMENT_NODE;
}
