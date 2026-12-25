import type { RenderedContext } from '../../../shared/inline/citationReader';
import type { ReadingModeContext } from '../context';

import { CSS_CLASSES } from '../../../core/constants';
import { changeManyNodes } from '../../../shared/rendering/manyNodeChanges';
import { ContentPiece, getInlineContent, isElement, isText } from '../../../shared/inline/inlineContent';
import { findFirstIndex } from '../../../shared/inline/textSearch';
import { getPrintedTitle } from '../shownSource';

/** Inline syntax of the plugin, which Obsidian has rendered as text. */
export interface InlineSyntax {
    isEnabled(context: ReadingModeContext): boolean;
    findMatches(piece: InlineTextPiece, context: ReadingModeContext): InlineReplacement[];
}

/** A part of a text node, which something else is shown for. */
export interface InlineReplacement {
    start: number;
    end: number;
    /** Only called if no other match has taken the text. */
    createNode(): Node;
}

/** The text of a paragraph or another run of inline content. */
export interface InlineTextRun extends RenderedContext {
    text: string;
}

/** A text node in a paragraph or another run of inline content. */
export interface InlineTextPiece<T extends Node = Text> {
    node: T;
    text: string;
    /** The same object for all pieces of the run. */
    run: InlineTextRun;
    /** The position in the text of the run. */
    start: number;
}

/** Text which is no Markdown, or which this plugin already shows for some syntax. */
const SKIP_SELECTOR = [
    'code',
    'pre',
    '.footnote-ref',
    '.math',
    '.cm-math',
    'mjx-container',
    `.${CSS_CLASSES.EXAMPLE_REF}`,
    `.${CSS_CLASSES.PANDOC_LIST_MARKER}`,
    `.${CSS_CLASSES.CUSTOM_LABEL_REFERENCE_PROCESSED}`,
    `.${CSS_CLASSES.FENCED_DIV_REFERENCE}`,
    `.${CSS_CLASSES.FENCED_DIV_CITATION_TEXT}`,
    `.${CSS_CLASSES.FENCED_DIV_HEADER}`,
    `.${CSS_CLASSES.FENCED_DIV_TITLE}`,
    `.${CSS_CLASSES.SUPERSCRIPT}`,
    `.${CSS_CLASSES.SUBSCRIPT}`,
    `.${CSS_CLASSES.SMART_DASH}`,
    `.${CSS_CLASSES.ESCAPED_TEXT}`
].join(', ');

/** Replace syntax in the text of the element. Of two which begin at the same place, the first wins. */
export function replaceInlineSyntax(context: ReadingModeContext, syntaxes: readonly InlineSyntax[]): void {
    const enabled = syntaxes.filter(syntax => syntax.isEnabled(context));
    if (enabled.length === 0) {
        return;
    }
    const { element } = context;
    const replacements = collectText(element).flatMap(piece => {
        const matches = selectMatches(enabled.flatMap(syntax => syntax.findMatches(piece, context)));
        return matches.length > 0 ? [{ node: piece.node, content: createReplacement(piece.text, matches) }] : [];
    });
    changeManyNodes(element, replacements.length, () => {
        replacements.forEach(({ node, content }) => node.replaceWith(content));
    });
}

/** Collect the text in which syntax is replaced, along with the text around it. */
function collectText(element: HTMLElement): InlineTextPiece[] {
    if (element.closest(SKIP_SELECTOR)) {
        return [];
    }
    const title = getPrintedTitle(element);
    return getInlineContent(element, {
        // An embedded note is processed on its own, with its own labels.
        isOpaque: child => child === title || child.matches(SKIP_SELECTOR) ||
            child.matches('.internal-embed') || isWikilink(child)
    }).flatMap(createPieces);
}

function createPieces(contents: readonly ContentPiece[]): InlineTextPiece[] {
    const starts: number[] = [];
    const getIndex = (offset: number): number => findFirstIndex(starts, offset + 1) - 1;
    const run: InlineTextRun = {
        text: contents.map(({ text }) => text).join(''),
        getParent: offset => contents[getIndex(offset)]?.node.parentNode,
        isAfterEmphasis: offset => {
            const index = getIndex(offset);
            return index > 0 && starts[index] === offset &&
                isEmphasisBefore(contents[index - 1].node, contents[index].node);
        }
    };
    let start = 0;
    return contents.flatMap(({ node, text }) => {
        const piece = { node, text, run, start };
        starts.push(start);
        start += text.length;
        return isTextPiece(piece) ? [piece] : [];
    });
}

/** Whether what ends between two nodes is emphasis, and not something else around it. */
function isEmphasisBefore(previous: Node, node: Node): boolean {
    let ended = previous;
    while (ended.parentNode && !ended.parentNode.contains(node)) {
        ended = ended.parentNode;
    }
    return isElement(ended) && ended.matches('em, strong');
}

function isTextPiece(piece: InlineTextPiece<Node>): piece is InlineTextPiece {
    return isText(piece.node);
}

/** Whether a link is one like `[[A -- B]]`, whose text is no Markdown. */
function isWikilink(element: Element): boolean {
    if (!element.matches('a.internal-link')) {
        return false;
    }
    const target = element.getAttribute('data-href') ?? '';
    // Only wikilinks have a label if their text is not the target.
    return element.hasAttribute('aria-label') ||
        element.textContent === target.split('#').filter(part => part !== '').join(' > ');
}

/** Leave out matches which overlap an earlier one. Those at the same place keep their order. */
function selectMatches(matches: InlineReplacement[]): InlineReplacement[] {
    let end = 0;
    return matches.sort((left, right) => left.start - right.start).filter(match => {
        const isFree = match.start >= end;
        end = isFree ? match.end : end;
        return isFree;
    });
}

function createReplacement(text: string, matches: readonly InlineReplacement[]): DocumentFragment {
    const content = document.createDocumentFragment();
    let end = 0;
    for (const match of matches) {
        content.append(text.slice(end, match.start), match.createNode());
        end = match.end;
    }
    content.append(text.slice(end));
    return content;
}
