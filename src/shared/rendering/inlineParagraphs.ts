/**
 * Starts a paragraph, so that what looks like the marker of a list or heading stays literal.
 * This plugin does not look for lists in such paragraphs either.
 */
export const INLINE_START = '<span></span> ';

/** Whether a paragraph was rendered from Markdown with `INLINE_START`. */
export function isInlineParagraph({ nodeName, firstChild }: Element): boolean {
    return nodeName === 'P' && firstChild?.nodeName === 'SPAN' && !firstChild.hasChildNodes();
}
