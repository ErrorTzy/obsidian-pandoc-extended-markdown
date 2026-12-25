/** The elements which Pandoc's HTML writer creates for a styled span. */
import type { PandocTableAttributes } from '../tables/types';
import type { SpanStyle } from './textStyles';

import { applyHtmlAttributes } from '../inline/htmlAttributes';
import { TEXT_STYLE_DEFINITIONS } from './textStyles';

/** Classes which Pandoc writes as an element of the same name. */
const ELEMENT_CLASSES = ['kbd', 'mark', 'dfn'];

/** Elements within each other, which are the same if there is only one. */
export interface StyleElements {
    outer: HTMLElement;
    inner: HTMLElement;
}

/** Create one element per style, each of which contains the next, within any others. */
export function createStyleElements({ styles, attributes }: SpanStyle): StyleElements {
    const elements = [
        ...attributes ? createAttributeElements(attributes) : [],
        ...styles.map(style => {
            const { tag, cssClass, pandocClass } = TEXT_STYLE_DEFINITIONS[style];
            const element = document.createElement(tag);
            element.className = [...pandocClass ? [pandocClass] : [], cssClass].join(' ');
            return element;
        })
    ];
    elements.slice(1).forEach((element, index) => elements[index].append(element));
    return { outer: elements[0], inner: elements[elements.length - 1] };
}

/** Write the elements as HTML, split at the place of their content. */
export function getStyleTags(style: SpanStyle): { opening: string; closing: string } {
    const { outer } = createStyleElements(style);
    const html = outer.outerHTML;
    const closingStart = html.search(/(?:<\/[a-z]+>)+$/);
    return {
        // Markdown ends a tag at a blank line, and a table cell at a line break.
        opening: html.slice(0, closingStart).replace(/\n/g, '&#10;'),
        closing: html.slice(closingStart)
    };
}

/**
 * The first class which is an element replaces the span. Pandoc drops any classes
 * before it, reverses those after it, and nests an element for every further one.
 */
function createAttributeElements({ id, classes, keyValues }: PandocTableAttributes): HTMLElement[] {
    const first = classes.findIndex(name => ELEMENT_CLASSES.includes(name));
    const following = first < 0 ? [] : classes.slice(first + 1);
    const element = document.createElement(first < 0 ? 'span' : classes[first]);
    applyHtmlAttributes(element, {
        id,
        classes: first < 0
            ? classes
            : following.filter(name => !ELEMENT_CLASSES.includes(name)).reverse(),
        keyValues
    });
    return [
        element,
        ...following
            .filter(name => ELEMENT_CLASSES.includes(name))
            .map(name => document.createElement(name))
    ];
}
