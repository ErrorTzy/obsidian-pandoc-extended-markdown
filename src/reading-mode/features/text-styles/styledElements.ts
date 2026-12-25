/** Gives rendered HTML the elements which Pandoc creates for the same source. */
import type { PandocTableAttributes } from '../../../shared/tables/types';
import type { TextStyle } from '../../../shared/textStyles/textStyles';

import { CSS_CLASSES } from '../../../core/constants';

import { createStyleElements } from '../../../shared/textStyles/styleElements';
import { getSpanStyle, TEXT_STYLE_DEFINITIONS, TEXT_STYLES } from '../../../shared/textStyles/textStyles';

/** Spans which may have a style, except those which this plugin has created. */
const STYLED_SPANS = TEXT_STYLES
    .flatMap(style => TEXT_STYLE_DEFINITIONS[style].sourceClasses)
    .map(name => `span.${name}:not(.${CSS_CLASSES.SMALL_CAPS})`)
    .concat('span[style]')
    .join(', ');
/** Pandoc keeps preformatted HTML as it is, and the others are not from the note. */
const VERBATIM_ELEMENTS = 'pre, .math, mjx-container, svg';
/** Excludes `<u>` elements of the note, which are raw HTML to Pandoc. */
const UNDERLINE = `u.${CSS_CLASSES.UNDERLINE}`;

/** Replace HTML such as `<span class="underline">`, which is the same as `[]{.underline}`. */
export function styleHtmlSpans(root: HTMLElement, styles: readonly TextStyle[]): void {
    root.querySelectorAll(STYLED_SPANS).forEach(span => {
        const style = span.closest(VERBATIM_ELEMENTS)
            ? null
            : getSpanStyle(readAttributes(span), styles);
        if (style) {
            const { outer, inner } = createStyleElements(style);
            inner.append(...Array.from(span.childNodes));
            span.replaceWith(outer);
        }
    });
}

function readAttributes(element: Element): PandocTableAttributes {
    return {
        id: element.id,
        // A repeated class counts twice, but is only once in the `classList`.
        classes: element.className.split(/\s+/).filter(Boolean),
        keyValues: Array.from(element.attributes)
            .filter(({ name }) => name !== 'id' && name !== 'class')
            .map(({ name, value }) => [name, value])
    };
}

/**
 * Pandoc joins underlined text without anything in between, unlike small caps. In
 * reverse order, the content of both parts is complete by then and stays as it is.
 */
export function joinUnderlinedText(root: HTMLElement): void {
    Array.from(root.querySelectorAll(UNDERLINE)).reverse().forEach(element => {
        const next = element.nextElementSibling;
        if (next?.matches(UNDERLINE) && next === element.nextSibling) {
            element.append(...Array.from(next.childNodes));
            next.remove();
        }
    });
}
