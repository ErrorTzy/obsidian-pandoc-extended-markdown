/**
 * Finds and replaces the citations which refer to something in the note. Pandoc replaces those of
 * examples, as in `(@good)`, and the Lua filter for fenced divs others, such as `@thm` and
 * `[see @thm]`. All others are left alone.
 */
import {
    Citation,
    CitationReader,
    ExampleReference,
    IsKnownKey,
    RenderedContext
} from './citationReader';

/** Find the citations in one run of inline content whose keys are all known. */
export function findCitations(text: string, isKnown: IsKnownKey, rendered?: RenderedContext): Citation[] {
    return text.includes('@') ? new CitationReader(text, isKnown, rendered).read().citations : [];
}

/**
 * Find what refers to an example if one has the label. Brackets make it a citation, as in
 * `[see (@good)]`, but it can be directly after a word.
 * @param isKnown Tells for which other keys citations are replaced, whose text can have references
 */
export function findExampleReferences(
    text: string,
    isKnown: IsKnownKey = () => false,
    rendered?: RenderedContext
): ExampleReference[] {
    return text.includes('@') ? new CitationReader(text, isKnown, rendered).read().references : [];
}

/** Replace the citations in source text for whose keys there are references. */
export function replaceCitations(
    source: string,
    getReference: (key: string) => string | undefined
): string {
    const citations = findCitations(source, key => getReference(key) !== undefined);
    return replaceRanges(source, citations.flatMap(({ parts }) => parts),
        ({ key, text }) => key === undefined ? text : getReference(key));
}

/** Replace the references in source text whose label has a number. */
export function replaceExampleReferences(
    source: string,
    getNumber: (label: string) => number | undefined,
    isKnown?: IsKnownKey
): string {
    return replaceRanges(source, findExampleReferences(source, isKnown), ({ label, hasParentheses }) => {
        const number = getNumber(label);
        return number === undefined ? undefined : formatExampleNumber(number, hasParentheses);
    });
}

export function formatExampleNumber(number: number, hasParentheses: boolean): string {
    return hasParentheses ? `(${number})` : String(number);
}

/** Replace ranges of a text which are in order, except those without a new text. */
export function replaceRanges<T extends { start: number; end: number }>(
    source: string,
    ranges: readonly T[],
    getText: (range: T) => string | undefined
): string {
    let end = 0;
    const parts = ranges.flatMap(range => {
        const text = getText(range);
        if (text === undefined) {
            return [];
        }
        const before = source.slice(end, range.start);
        end = range.end;
        return [before, text];
    });
    return parts.join('') + source.slice(end);
}
