import { CSS_CLASSES } from '../../../core/constants';
import { changeManyNodes } from '../../../shared/utils/documentChanges';

import { isInEmbed } from '../../utils/sectionContent';
import { getPrintedTitle } from '../shownSource';
import { InlineTextMatch, InlineTextProcessor, ReadingModeContext } from '../types';

interface ProcessorMatch extends InlineTextMatch {
    processor: InlineTextProcessor;
}

const SKIP_SELECTOR = [
    'code',
    'pre',
    '.math',
    '.cm-math',
    'mjx-container',
    `.${CSS_CLASSES.EXAMPLE_REF}`,
    `span.${CSS_CLASSES.EXAMPLE_LIST}`,
    `.${CSS_CLASSES.PANDOC_LIST_MARKER}`,
    `.${CSS_CLASSES.CUSTOM_LABEL_REFERENCE_PROCESSED}`,
    `.${CSS_CLASSES.FENCED_DIV_REFERENCE}`,
    `.${CSS_CLASSES.FENCED_DIV_HEADER}`,
    `.${CSS_CLASSES.FENCED_DIV_TITLE}`,
    `.${CSS_CLASSES.PANDOC_INVALID_NATIVE_LIST}`,
    `.${CSS_CLASSES.SUPERSCRIPT}`,
    `.${CSS_CLASSES.SUBSCRIPT}`,
    `.${CSS_CLASSES.SMART_DASH}`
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

    const replacements = collectTextNodes(element).flatMap(node => {
        const content = createReplacement(node, context, activeProcessors);
        return content ? [{ node, content }] : [];
    });
    changeManyNodes(element, replacements.length, () => {
        replacements.forEach(({ node, content }) => node.replaceWith(content));
    });
}

function collectTextNodes(element: HTMLElement): Text[] {
    const skipped = new Map<Element, boolean>();
    // An embedded note is processed on its own, with its own labels.
    const hasEmbeds = element.querySelector('.internal-embed') !== null;
    const title = getPrintedTitle(element);
    const walker = document.createTreeWalker(
        element,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!parent || isInSkippedElement(parent, skipped) ||
                    title?.contains(parent) || (hasEmbeds && isInEmbed(parent, element))) {
                    return NodeFilter.FILTER_REJECT;
                }

                return node.textContent
                    ? NodeFilter.FILTER_ACCEPT
                    : NodeFilter.FILTER_REJECT;
            }
        }
    );
    const nodes: Text[] = [];

    while (walker.nextNode()) {
        nodes.push(walker.currentNode as Text);
    }

    return nodes;
}

/** Like `closest()`, but each element is only checked once for all text in it. */
function isInSkippedElement(element: Element, skipped: Map<Element, boolean>): boolean {
    const unchecked: Element[] = [];
    let current: Element | null = element;
    while (current && !skipped.has(current)) {
        unchecked.push(current);
        if (current.matches(SKIP_SELECTOR)) {
            skipped.set(current, true);
            break;
        }
        current = current.parentElement;
    }
    const isSkipped = current !== null && skipped.get(current) === true;
    unchecked.forEach(checked => skipped.set(checked, isSkipped));
    return isSkipped;
}

/** Create the content which replaces a text node, or null if it has no matches. */
function createReplacement(
    node: Text,
    context: ReadingModeContext,
    processors: InlineTextProcessor[]
): DocumentFragment | null {
    const text = node.data;
    const matches = collectMatches(text, node, context, processors);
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
    text: string,
    node: Text,
    context: ReadingModeContext,
    processors: InlineTextProcessor[]
): ProcessorMatch[] {
    const candidates = processors.flatMap(processor =>
        processor.findMatches(text, node, context)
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
