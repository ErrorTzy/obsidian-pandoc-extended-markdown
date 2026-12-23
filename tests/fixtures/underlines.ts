import type { DocumentSpan } from '../../src/shared/underline/documentSpans';

import { normalizeSettings } from '../../src/shared/types/settingsTypes';
import { findDocumentSpans } from '../../src/shared/underline/documentSpans';
import { createTableOptions } from '../../src/shared/utils/tableOptions';

/** Lists as Pandoc reads them by default, without this plugin's extensions of them. */
const OPTIONS = createTableOptions({
    ...normalizeSettings({}),
    enableListsWithoutPrecedingBlankline: false,
    enableReadableFencedDivSyntax: false
});

export function findSpans(markdown: string): DocumentSpan[] {
    return findDocumentSpans(markdown.split('\n'), OPTIONS);
}

/** The shown text of every underlined span, without the delimiters of nested ones. */
export function describeUnderlines(markdown: string): string[] {
    const spans = findSpans(markdown);
    const hidden = spans
        .filter(({ kind }) => kind !== 'math')
        .flatMap(({ opening, closing }) => [...opening, ...closing]);
    return spans
        .filter(({ kind }) => kind === 'underline')
        .map(({ content }) => getWords(content.map(({ from, to }) =>
            Array.from({ length: to - from }, (_, index) => from + index)
                .filter(offset => !hidden.some(range => offset >= range.from && offset < range.to))
                .map(offset => markdown[offset])
                .join('')).join('\n')));
}

/** The text of every `<u>`, comparable to the description of the source. */
export function describeHtmlUnderlines(html: string): string[] {
    const container = document.createElement('div');
    container.innerHTML = html;
    return Array.from(container.querySelectorAll('u')).map(element => getWords(element.textContent ?? ''));
}

/** Markup characters differ between source and output, but words do not. */
function getWords(text: string): string {
    return (text.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
}
