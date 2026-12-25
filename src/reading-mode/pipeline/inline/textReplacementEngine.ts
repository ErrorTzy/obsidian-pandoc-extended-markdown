import { CSS_CLASSES } from '../../../core/constants';
import { changeManyNodes } from '../../../shared/utils/documentChanges';
import { ContentPiece, getInlineContent, isElement, isText } from '../../../shared/utils/inlineContent';
import { findFirstIndex } from '../../../shared/utils/textSearch';

import { getPrintedTitle } from '../shownSource';
import {
    InlineTextMatch,
    InlineTextPiece,
    InlineTextProcessor,
    InlineTextRun,
    ReadingModeContext
} from '../types';

interface ProcessorMatch extends InlineTextMatch {
    processor: InlineTextProcessor;
}

const SKIP_SELECTOR = [
    'code',
    'pre',
    '.footnote-ref',
    '.math',
    '.cm-math',
    'mjx-container',
    `.${CSS_CLASSES.EXAMPLE_REF}`,
    `span.${CSS_CLASSES.EXAMPLE_LIST}`,
    `.${CSS_CLASSES.PANDOC_LIST_MARKER}`,
    `.${CSS_CLASSES.CUSTOM_LABEL_REFERENCE_PROCESSED}`,
    `.${CSS_CLASSES.FENCED_DIV_REFERENCE}`,
    `.${CSS_CLASSES.FENCED_DIV_CITATION_TEXT}`,
    `.${CSS_CLASSES.FENCED_DIV_HEADER}`,
    `.${CSS_CLASSES.FENCED_DIV_TITLE}`,
    `.${CSS_CLASSES.PANDOC_INVALID_NATIVE_LIST}`,
    `.${CSS_CLASSES.SUPERSCRIPT}`,
    `.${CSS_CLASSES.SUBSCRIPT}`,
    `.${CSS_CLASSES.SMART_DASH}`,
    `.${CSS_CLASSES.ESCAPED_TEXT}`
].join(', ');

export function processInlineTextNodes(
    element: HTMLElement,
    context: ReadingModeContext,
    processors: InlineTextProcessor[]
): void {
    const activeProcessors = processors
        .filter(processor => processor.isEnabled?.(context) ?? true)
        .sort((a, b) => a.priority - b.priority);

    if (activeProcessors.length === 0) {
        return;
    }

    const replacements = collectText(element).flatMap(piece => {
        const content = createReplacement(piece, context, activeProcessors);
        return content ? [{ node: piece.node, content }] : [];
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

/** Create the content which replaces a text node, or null if it has no matches. */
function createReplacement(
    piece: InlineTextPiece,
    context: ReadingModeContext,
    processors: InlineTextProcessor[]
): DocumentFragment | null {
    const { text } = piece;
    const matches = collectMatches(piece, context, processors);
    if (matches.length === 0) {
        return null;
    }

    const content = document.createDocumentFragment();
    let lastIndex = 0;

    for (const match of matches) {
        if (match.start > lastIndex) {
            content.append(text.substring(lastIndex, match.start));
        }

        const replacement = match.processor.createReplacement(match, context);
        content.append(...(Array.isArray(replacement) ? replacement : [replacement]));
        lastIndex = match.end;
    }

    if (lastIndex < text.length) {
        content.append(text.substring(lastIndex));
    }

    return content;
}

function collectMatches(
    piece: InlineTextPiece,
    context: ReadingModeContext,
    processors: InlineTextProcessor[]
): ProcessorMatch[] {
    const { text } = piece;
    const candidates = processors.flatMap(processor =>
        processor.findMatches(text, piece, context)
            .filter(match => isValidMatch(match, text))
            .map(match => ({ ...match, processor }))
    );

    candidates.sort((a, b) =>
        a.start - b.start ||
        a.processor.priority - b.processor.priority ||
        (a.end - a.start) - (b.end - b.start) ||
        a.processor.name.localeCompare(b.processor.name)
    );

    const accepted: ProcessorMatch[] = [];
    let occupiedUntil = 0;
    for (const match of candidates) {
        if (match.start < occupiedUntil) {
            continue;
        }

        accepted.push(match);
        occupiedUntil = match.end;
    }

    return accepted;
}

function isValidMatch(match: InlineTextMatch, text: string): boolean {
    return Number.isInteger(match.start) &&
        Number.isInteger(match.end) &&
        match.start >= 0 &&
        match.end > match.start &&
        match.end <= text.length;
}
