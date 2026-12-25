/**
 * Tells which brackets in the text of a section are styled text in its source. The
 * text has neither the backslashes of the source nor all attributes as written.
 */
import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocContainerLine } from '../../../shared/tables/blockWalker';
import type { InlineSource } from '../../../shared/textStyles/inlineSources';
import type { RenderedSpan } from '../../../shared/textStyles/renderedTextStyles';
import type { SpanStyle, TextStyle } from '../../../shared/textStyles/textStyles';

import { createDocumentLines } from '../../../shared/tables/documentTables';
import { findInlineSources } from '../../../shared/textStyles/inlineSources';
import { findRenderedStyledSpans, findStyledSpans } from '../../../shared/textStyles/inlineSpans';
import { getRenderedTexts } from '../../../shared/textStyles/renderedText';
import { getEnabledTextStyles, mayContainStyledAttributes } from '../../../shared/textStyles/textStyles';
import { withErrorBoundary } from '../../../shared/utils/errorHandler';
import { findLineIndex, getLineStarts } from '../../../shared/utils/lineStarts';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { createDocumentCache } from '../../utils/documentCache';

/** References and HTML entities, whose rendered text is not in the source. */
const REPLACED_SYNTAX = /@|\{::|&#?\w+;/;

/** Brackets which look like styled text once they are rendered. */
export interface SourceSpan extends RenderedSpan {
    line: number;
    /** Whether the text belongs to a footnote, which Obsidian shows at the end. */
    isNote: boolean;
    /** Null for other syntax, as for an escaped bracket. */
    style: SpanStyle | null;
}

/**
 * Find the spans of a text in their order. If that fails, brackets stay as they are, as
 * Obsidian does not show any section of a note after an error.
 */
export function findSourceSpans(lines: PandocContainerLine[], config: ProcessorConfig): SourceSpan[] {
    const styles = getEnabledTextStyles(config);
    return withErrorBoundary(
        () => findInlineSources(lines, createTableOptions(config), mayContainStyledAttributes)
            .flatMap(source => findInlineSpans(source, styles)),
        [],
        'Find styled text'
    );
}

/** Find the spans of a document, for each of its sections. */
export const getSourceSpans = createDocumentCache((text, config) =>
    findSourceSpans(createDocumentLines(text.split('\n')), config));

function findInlineSpans(
    { text, lines, isNote }: InlineSource,
    styles: readonly TextStyle[]
): SourceSpan[] {
    const styled = new Map(findStyledSpans(text, styles).map(span => [span.from, span]));
    const lineStarts = getLineStarts(text.split('\n'));
    return getRenderedTexts(text).flatMap((rendered, index) =>
        findRenderedStyledSpans(rendered.text, styles).map((span): SourceSpan => {
            const offset = rendered.offsets[span.from];
            return {
                content: rendered.text.slice(span.contentFrom, span.contentTo),
                attributes: rendered.text.slice(span.contentTo, span.to),
                line: lines[findLineIndex(lineStarts, offset)],
                isNote: isNote || index > 0,
                style: styled.get(offset) ?? null
            };
        }));
}

/** Find the source of rendered spans, both of which are in the order of the text. */
export function matchSourceSpans(
    rendered: readonly RenderedSpan[],
    source: readonly SourceSpan[]
): Array<SpanStyle | null> {
    const takeExact = createMatcher(source, getSpanKey);
    const exact = rendered.map(takeExact);
    const taken = new Set(exact);
    const takeReplaced = createMatcher(
        source.filter(span => REPLACED_SYNTAX.test(span.content) && !taken.has(span)),
        getAttributesKey
    );
    return rendered.map((span, index) =>
        (exact[index] ?? takeReplaced(span))?.style ?? null);
}

/** Take each source span once, for the first rendered span with the same key. */
function createMatcher(
    source: readonly SourceSpan[],
    getKey: (span: RenderedSpan) => string
): (span: RenderedSpan) => SourceSpan | undefined {
    const candidates = new Map<string, SourceSpan[]>();
    source.forEach(span => {
        const key = getKey(span);
        const spans = candidates.get(key);
        if (spans) {
            spans.push(span);
        } else {
            candidates.set(key, [span]);
        }
    });
    return span => candidates.get(getKey(span))?.shift();
}

function getSpanKey(span: RenderedSpan): string {
    return `${getAttributesKey(span)} ${getWordCharacters(span.content)}`;
}

function getAttributesKey({ attributes }: RenderedSpan): string {
    return getWordCharacters(attributes);
}

/** Only letters and numbers are the same in the source of formatted text. */
function getWordCharacters(text: string): string {
    return text.replace(/[^\p{L}\p{N}]/gu, '');
}
