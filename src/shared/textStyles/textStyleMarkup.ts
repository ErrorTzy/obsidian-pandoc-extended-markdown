/** Shows styled text where Obsidian's Markdown renderer creates the content. */
import type { PandocBlockOptions } from '../tables/blockWalker';
import type { InlineSpan } from './inlineSpans';
import type { TextStyle } from './textStyles';

import { findDocumentSpans } from './documentSpans';
import { findRenderedStyledSpans, findStyledSpans } from './inlineSpans';
import { mayContainStyledText, TEXT_STYLE_DEFINITIONS } from './textStyles';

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

const OPAQUE_ELEMENTS = 'code, pre, .math, mjx-container, svg, img, button';
const BLOCK_ELEMENTS =
    'p, div:not(.math), ul, ol, li, dl, dt, dd, blockquote, h1, h2, h3, h4, h5, h6, table, tr, td, th, hr';
/** Stands for an opaque element in the searched text. */
const OBJECT_REPLACEMENT = '\uFFFC';

/** Write the styled text of a paragraph as HTML, which Markdown can contain. */
export function renderInlineTextStyles(source: string, styles: readonly TextStyle[]): string {
    return applyReplacements(source, findStyledSpans(source, styles)
        .flatMap(span => [
            { from: span.from, to: span.contentFrom, text: getOpeningTags(span.styles) },
            { from: span.contentTo, to: span.to, text: getClosingTags(span.styles) }
        ]));
}

/** Write the styled text of a sequence of blocks as HTML. */
export function renderBlockTextStyles(
    source: string,
    options: PandocBlockOptions,
    styles: readonly TextStyle[]
): string {
    if (!mayContainStyledText(source)) {
        return source;
    }
    return applyReplacements(source, findDocumentSpans(source.split('\n'), options, styles)
        .filter(({ kind }) => kind === 'styled')
        .flatMap(span => [
            ...span.opening.map((range, index) => ({
                ...range,
                text: index === span.opening.length - 1 ? getOpeningTags(span.styles) : ''
            })),
            ...span.closing.map((range, index) => ({
                ...range,
                text: index === 0 ? getClosingTags(span.styles) : ''
            }))
        ]));
}

function getOpeningTags(styles: readonly TextStyle[]): string {
    return styles.map(style => {
        const { tag, cssClass } = TEXT_STYLE_DEFINITIONS[style];
        return `<${tag} class="${cssClass}">`;
    }).join('');
}

function getClosingTags(styles: readonly TextStyle[]): string {
    return styles.map(style => `</${TEXT_STYLE_DEFINITIONS[style].tag}>`).reverse().join('');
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

/** Add plain text to an element, with its styled parts in their own elements. */
export function appendStyledText(
    element: HTMLElement,
    source: string,
    styles: readonly TextStyle[]
): void {
    let position = 0;
    for (const span of findStyledSpans(source, styles)) {
        const { from, contentFrom, contentTo, to } = span;
        // Nested spans were added with the one around them.
        if (from < position) {
            continue;
        }
        element.append(source.slice(position, from));
        const { outer, inner } = createStyleElements(span.styles);
        appendStyledText(inner, source.slice(contentFrom, contentTo), styles);
        element.append(outer);
        position = to;
    }
    element.append(source.slice(position));
}

/** Create one element per style, each of which contains the next. */
function createStyleElements(
    styles: readonly TextStyle[]
): { outer: HTMLElement; inner: HTMLElement } {
    const elements = styles.map(style => {
        const { tag, cssClass } = TEXT_STYLE_DEFINITIONS[style];
        const element = document.createElement(tag);
        element.className = cssClass;
        return element;
    });
    elements.slice(1).forEach((element, index) => elements[index].append(element));
    return { outer: elements[0], inner: elements[elements.length - 1] };
}

/**
 * Style text in rendered content whose source is not available. The renderer
 * has already removed backslashes, so an escaped bracket looks like any other.
 */
export function styleRenderedContent(
    element: HTMLElement,
    styles: readonly TextStyle[]
): void {
    if (!mayContainStyledText(element.textContent ?? '')) {
        return;
    }
    // Every change replaces nodes, so spans are applied one by one, inner ones first.
    for (;;) {
        const match = getInlineRuns(element)
            .map(pieces => ({ pieces, span: findLastSpan(pieces, styles) }))
            .find(({ span }) => span !== undefined);
        if (!match?.span) {
            return;
        }
        styleSpan(match.span, match.pieces);
    }
}

function findLastSpan(
    pieces: ContentPiece[],
    styles: readonly TextStyle[]
): InlineSpan | undefined {
    const text = pieces.map(({ node }) => isText(node) ? node.data : OBJECT_REPLACEMENT).join('');
    return findRenderedStyledSpans(text, styles).pop();
}

function styleSpan(span: InlineSpan, pieces: ContentPiece[]): void {
    const opening = createRange(pieces, span.from, span.contentFrom);
    const content = createRange(pieces, span.contentFrom, span.contentTo);
    const closing = createRange(pieces, span.contentTo, span.to);
    // From the end, as a change moves the ranges which start at the same position.
    closing.deleteContents();
    if (span.contentFrom < span.contentTo) {
        const { outer, inner } = createStyleElements(span.styles);
        inner.appendChild(content.extractContents());
        content.insertNode(outer);
    }
    opening.deleteContents();
}

/** Get the content of every paragraph, or other block which contains text. */
function getInlineRuns(element: HTMLElement): ContentPiece[][] {
    let run: ContentPiece[] = [];
    const runs = [run];
    const startRun = (): void => {
        run = [];
        runs.push(run);
    };
    const addPiece = (node: Text | Element, length: number): void => {
        const from = run[run.length - 1]?.to ?? 0;
        run.push({ node, from, to: from + length });
    };
    const visitChildren = (parent: Node): void => parent.childNodes.forEach(node => {
        if (isText(node)) {
            addPiece(node, node.data.length);
        } else if (isElement(node) && node.matches(BLOCK_ELEMENTS)) {
            startRun();
            visitChildren(node);
            startRun();
        } else if (isElement(node) && node.matches(OPAQUE_ELEMENTS)) {
            addPiece(node, OBJECT_REPLACEMENT.length);
        } else {
            visitChildren(node);
        }
    });
    visitChildren(element);
    return runs;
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
