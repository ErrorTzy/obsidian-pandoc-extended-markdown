import type { InlineSpan } from '../../../shared/textStyles/inlineSpans';
import type { TextStyle } from '../../../shared/textStyles/textStyles';

import { findStyledSpans } from '../../../shared/textStyles/inlineSpans';

export interface ScriptMatch {
    from: number;
    to: number;
    rawText: string;
    content: string;
}

/** Stands for a delimiter, so that brackets do not end the script around them. */
const DELIMITER_MASK = '\uFFFC';
const UNESCAPED_SPACE = /(?<!\\)\s/;

/**
 * Find superscripts or subscripts, whose patterns exclude brackets. A script may
 * still contain styled text, as in `H~[2]{.underline}~O`, but not a part of it.
 */
export function findScriptMatches(
    text: string,
    pattern: RegExp,
    styles: readonly TextStyle[]
): ScriptMatch[] {
    const spans = findStyledSpans(text, styles);
    const masked = maskDelimiters(text, spans);
    const matches: ScriptMatch[] = [];
    const matcher = new RegExp(pattern.source, pattern.flags);
    for (let match = matcher.exec(masked); match; match = matcher.exec(masked)) {
        const from = match.index;
        const to = from + match[0].length;
        const rawText = text.slice(from, to);
        if (masked.slice(from, to) !== rawText && !isScriptAround(spans, from, to, rawText)) {
            matcher.lastIndex = from + 1;
            continue;
        }
        matches.push({ from, to, rawText, content: rawText.slice(1, -1) });
    }
    return matches;
}

function maskDelimiters(text: string, spans: InlineSpan[]): string {
    return spans.reduce((masked, { from, contentFrom, contentTo, to }) =>
        masked.slice(0, from) + DELIMITER_MASK.repeat(contentFrom - from) +
        masked.slice(contentFrom, contentTo) + DELIMITER_MASK.repeat(to - contentTo) +
        masked.slice(to), text);
}

/** Whether a script has whole styled spans, in text without spaces. */
function isScriptAround(
    spans: InlineSpan[],
    from: number,
    to: number,
    rawText: string
): boolean {
    const shownText = spans
        .filter(span => span.from >= from && span.to <= to)
        .reduceRight((shown, span) =>
            shown.slice(0, span.contentTo - from) + shown.slice(span.to - from), rawText);
    return !UNESCAPED_SPACE.test(shownText) && spans.every(span =>
        span.to <= from || span.from >= to ||
        (span.from > from && span.to < to) ||
        (span.contentFrom <= from && span.contentTo >= to));
}
