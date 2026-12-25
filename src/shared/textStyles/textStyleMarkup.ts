/** Shows styled text where Obsidian's Markdown renderer creates the content. */
import type { PandocBlockOptions } from '../tables/blockWalker';
import type { TextStyle } from './textStyles';

import { findFragmentSpans } from './documentSpans';
import { findStyledSpans } from './inlineSpans';
import { createStyleElements, getStyleTags } from './styleElements';
import { mayContainStyledText } from './textStyles';

const ESCAPED_CHARACTER = /\\([^\p{L}\p{N}])/gu;

interface Replacement {
    from: number;
    to: number;
    text: string;
}

/** Write the styled text of a paragraph as HTML, which Markdown can contain. */
export function renderInlineTextStyles(source: string, styles: readonly TextStyle[]): string {
    return applyReplacements(source, findStyledSpans(source, styles)
        .flatMap(span => {
            const { opening, closing } = getStyleTags(span);
            return [
                { from: span.from, to: span.contentFrom, text: opening },
                { from: span.contentTo, to: span.to, text: closing }
            ];
        }));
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
    return applyReplacements(source, findFragmentSpans(source.split('\n'), options, styles)
        .filter(({ kind }) => kind === 'styled')
        .flatMap(span => {
            const { opening, closing } = getStyleTags(span);
            return [
                ...span.opening.map((range, index) => ({
                    ...range,
                    text: index === span.opening.length - 1 ? opening : ''
                })),
                ...span.closing.map((range, index) => ({
                    ...range,
                    text: index === 0 ? closing : ''
                }))
            ];
        }));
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

/** Add the text of a source to an element, with its styled parts in their own elements. */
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
        element.append(unescapeText(source.slice(position, from)));
        const { outer, inner } = createStyleElements(span);
        appendStyledText(inner, source.slice(contentFrom, contentTo), styles);
        element.append(outer);
        position = to;
    }
    element.append(unescapeText(source.slice(position)));
}

function unescapeText(source: string): string {
    return source.replace(ESCAPED_CHARACTER, '$1');
}
