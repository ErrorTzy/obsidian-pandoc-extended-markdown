import type { PandocBlockOptions } from '../blocks/blockWalker';

import { readDefinedTerms } from '../document/documentDefinitions';

/** The source around styled text. */
export interface TermStyle {
    opening: string;
    closing: string;
}

export const BOLD_TERM: TermStyle = { opening: '**', closing: '**' };
export const UNDERLINED_TERM: TermStyle = { opening: '<span class="underline">', closing: '</span>' };

/**
 * Remove a style from all terms of a document if any of them has it, and else add it to all.
 * Terms which only have the style in a part of them stay as they are.
 */
export function toggleTermStyle(text: string, style: TermStyle, options: PandocBlockOptions): string {
    const lines = text.split('\n');
    const terms = readDefinedTerms(text, options).map(({ position }) => {
        const source = lines[position.line].slice(position.ch).trimEnd();
        return { ...position, source, content: getStyledContent(source, style) };
    });
    const isStyled = terms.some(({ content }) => content !== null);
    for (const { line, ch, source, content } of terms) {
        const canStyle = !isStyled && !source.includes(style.opening);
        const replacement = canStyle ? style.opening + source + style.closing : content ?? source;
        lines[line] = lines[line].slice(0, ch) + replacement + lines[line].slice(ch + source.length);
    }
    return lines.join('\n');
}

/** Get the text in a style, or null if not all of a term has it. */
function getStyledContent(source: string, { opening, closing }: TermStyle): string | null {
    const content = source.slice(opening.length, -closing.length);
    return content !== '' && !content.includes(opening) && source === opening + content + closing
        ? content
        : null;
}
