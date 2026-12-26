import type { InlineSpan } from './inlineSpans';

import { isEscaped } from '../inline/escapes';

export interface ScriptMatch {
    from: number;
    to: number;
    rawText: string;
    content: string;
}

/** The element which shows a script: a superscript, as in `x^2^`, or a subscript, as in `H~2~O`. */
export type ScriptTag = 'sup' | 'sub';

/** Obsidian has taken the backslash off all escaped characters except for spaces. */
const RENDERED_SCRIPTS: Record<ScriptTag, RegExp> = {
    sup: /\^([^\s^\x60]|\\[ ])+?\^/g,
    sub: /~([^\s~\x60]|\\[ ])+?~(?!~)/g
};
/**
 * A backslash keeps any character from being syntax. Dollars and backticks are excluded, so that
 * math like $R^{+}_{xy}$ and code stay as they are, and brackets because of footnotes like [^1].
 */
const SOURCE_SCRIPTS: Record<ScriptTag, RegExp> = {
    sup: /\^(?:\\[^\p{L}\p{N}\n]|\\(?=[\p{L}\p{N}])|[^^\s$\x5B\x5D\x60\\])+?\^/gu,
    sub: /~(?:\\[^\p{L}\p{N}\n]|\\(?=[\p{L}\p{N}])|[^~\s$\x5B\x5D\x60\\])+?~(?!~)/gu
};
/** Stands for a delimiter, so that brackets do not end the script around them. */
const DELIMITER_MASK = '\uFFFC';
const UNESCAPED_SPACE = /(?:^|[^\\])\s/;

/**
 * Find superscripts or subscripts in text with the given styled spans. A script may
 * contain styled text, as in `H~[2]{.underline}~O`, but not a part of it.
 */
export function findScriptMatches(
    tag: ScriptTag,
    text: string,
    spans: InlineSpan[],
    /** Whether the text is a source, and not what Obsidian has rendered. */
    isSource: boolean
): ScriptMatch[] {
    const masked = maskDelimiters(text, spans);
    const matches: ScriptMatch[] = [];
    const matcher = (isSource ? SOURCE_SCRIPTS : RENDERED_SCRIPTS)[tag];
    matcher.lastIndex = 0;
    for (let match = matcher.exec(masked); match; match = matcher.exec(masked)) {
        const from = match.index;
        const to = from + match[0].length;
        const rawText = text.slice(from, to);
        // Two tildes delimit struck out text.
        const isStrikethrough = tag === 'sub' && masked[from - 1] === '~';
        if (isStrikethrough || (isSource && isEscaped(text, from)) ||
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
