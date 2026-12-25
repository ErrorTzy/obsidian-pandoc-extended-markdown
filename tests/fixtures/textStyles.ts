import type { DocumentSpan } from '../../src/shared/textStyles/documentSpans';

import { findDocumentSpans } from '../../src/shared/textStyles/documentSpans';
import { TEXT_STYLES } from '../../src/shared/textStyles/textStyles';
import { normalizeSettings } from '../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../src/shared/blocks/blockOptions';

/** Lists as Pandoc reads them by default, without this plugin's extensions of them. */
const OPTIONS = createTableOptions({
    ...normalizeSettings({}),
    enableListsWithoutPrecedingBlankline: false,
    enableReadableFencedDivSyntax: false
});

export function findSpans(markdown: string): DocumentSpan[] {
    return findDocumentSpans(markdown.split('\n'), OPTIONS, TEXT_STYLES);
}

/**
 * Every style with the text which it applies to, as in `underline: a b`. The text
 * leaves out footnotes and the delimiters of nested spans.
 */
export function describeStyledText(markdown: string): string[] {
    const spans = findSpans(markdown);
    const hidden = spans
        .filter(({ kind }) => kind !== 'math' && kind !== 'note')
        .flatMap(({ opening, closing }) => [...opening, ...closing]);
    return spans.flatMap(({ styles, content, from: start }) => {
        const notes = spans.filter(({ kind, from }) => kind === 'note' && from > start);
        const text = getWords(content.map(({ from, to }) =>
            Array.from({ length: to - from }, (_, index) => from + index)
                .filter(offset => ![...hidden, ...notes].some(range => offset >= range.from && offset < range.to))
                .map(offset => markdown[offset])
                .join('')).join('\n').replace(/\[\^\w+\]/g, ' '));
        return styles.map(style => `${style}: ${text}`);
    });
}

/** The styles in Pandoc's HTML, comparable to the description of the source. */
export function describeHtmlStyledText(html: string): string[] {
    const container = document.createElement('div');
    container.innerHTML = html;
    container.querySelectorAll('.footnote-ref').forEach(element => element.replaceWith(' '));
    return Array.from(container.querySelectorAll('u, span.smallcaps')).map(element =>
        `${element.matches('u') ? 'underline' : 'smallcaps'}: ${getWords(element.textContent ?? '')}`);
}

/** Markup characters differ between source and output, but words do not. */
function getWords(text: string): string {
    return (text.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
}
