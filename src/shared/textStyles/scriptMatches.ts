import type { InlineSpan } from './inlineSpans';

import { isEscaped } from '../utils/smartDash';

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
 * Find superscripts or subscripts in text with the given styled spans. A script may
 * contain styled text, as in `H~[2]{.underline}~O`, but not a part of it.
 */
export function findScriptMatches(
    text: string,
    pattern: RegExp,
    spans: InlineSpan[],
    /** Whether a backslash before the script makes it text. */
    isSource = false
): ScriptMatch[] {
    const masked = maskDelimiters(text, spans);
    const matches: ScriptMatch[] = [];
    const matcher = new RegExp(pattern.source, pattern.flags);
    for (let match = matcher.exec(masked); match; match = matcher.exec(masked)) {
        const from = match.index;
        const to = from + match[0].length;
        const rawText = text.slice(from, to);
        if ((isSource && isEscaped(text, from)) ||
            (masked.slice(from, to) !== rawText && !isScriptAround(spans, from, to, rawText))) {
            matcher.lastIndex = from + 1;
            continue;
        }
        matches.push({ from, to, rawText, content: rawText.slice(1, -1) });
    }
    return matches;
}

function maskDelimiters(text: string, spans: InlineSpan[]): string {
    if (spans.length === 0) {
        return text;
    }
    const characters = text.split('');
    for (const { from, contentFrom, contentTo, to } of spans) {
        characters.fill(DELIMITER_MASK, from, contentFrom).fill(DELIMITER_MASK, contentTo, to);
    }
    return characters.join('');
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
