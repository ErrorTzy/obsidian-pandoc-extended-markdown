/**
 * Decorates underlined text and small caps. The text itself is only marked, so that
 * Obsidian and the processing pipeline keep rendering what is nested in it.
 */
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Range } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView } from '@codemirror/view';

import type { PandocExtendedMarkdownSettings } from '../../core/settings';
import type { DocumentRange, DocumentSpan } from '../../shared/textStyles/documentSpans';

import { CSS_CLASSES } from '../../core/constants';

import { TEXT_STYLE_DEFINITIONS } from '../../shared/textStyles/textStyles';
import { getProcessingRange } from '../pipeline/context/processingRange';
import { scanStyledText } from '../scanners/textStyleScanner';
import { InlineMathWidget } from '../widgets';

/** Holds the destination of a link which this plugin opens. */
export const LINK_TARGET_ATTRIBUTE = 'data-pem-href';

const PARSE_TIMEOUT_MS = 20;
/** Obsidian gives every token in brackets this name, unless it reads them as a link. */
const BRACKETED_TOKEN = /hmd-barelink/;
/** Obsidian hides these characters, except in brackets. */
const FORMATTING_TOKEN =
    /^(?=.*hmd-barelink).*formatting-(?:strong|em|strikethrough|highlight|code|escape)(?![a-z])/;

export function createTextStyleDecorations(
    view: EditorView,
    settings: PandocExtendedMarkdownSettings
): DecorationSet {
    const spans = scanStyledText(view.state.doc, settings);
    if (spans.length === 0) {
        return Decoration.none;
    }
    const { renderRanges } = getProcessingRange(view);
    const visible = spans.filter(({ from, to }) =>
        renderRanges.some(range => to > range.from && from < range.to));
    if (visible.length === 0) {
        return Decoration.none;
    }
    const end = visible.reduce((last, { to }) => Math.max(last, to), 0);
    const builder = new TextStyleDecorationBuilder(view, end);
    return Decoration.set(visible.flatMap(span => builder.decorate(span)), true);
}

class TextStyleDecorationBuilder {
    private readonly tree: ReturnType<typeof syntaxTree>;

    constructor(private readonly view: EditorView, end: number) {
        this.tree = ensureSyntaxTree(view.state, end, PARSE_TIMEOUT_MS) ?? syntaxTree(view.state);
    }

    decorate(span: DocumentSpan): Range<Decoration>[] {
        // Obsidian ends some code and math blocks at a different line than Pandoc.
        if (span.kind !== 'math' && this.hasToken(span.from, /math|codeblock/)) {
            return [];
        }
        const isTouched = this.view.state.selection.ranges.some(({ from, to }) =>
            from <= span.to && to >= span.from);
        switch (span.kind) {
            case 'styled':
                return this.decorateStyledText(span, isTouched);
            case 'math':
                return isTouched ? exempt(span) : this.decorateMath(span);
            case 'link':
                return this.decorateLink(span, isTouched);
            case 'wikilink':
                return isTouched ? exemptDelimiters(span) : hideDelimiters(span);
            case 'note':
                return exempt(span);
        }
    }

    private decorateStyledText(span: DocumentSpan, isTouched: boolean): Range<Decoration>[] {
        const classes = [
            CSS_CLASSES.STYLED_TEXT,
            ...span.styles.map(style => TEXT_STYLE_DEFINITIONS[style].cssClass),
            ...(span.inLink ? [CSS_CLASSES.STYLED_IN_LINK] : [])
        ];
        const text = mark(span.content, { class: classes.join(' ') });
        return isTouched
            ? [
                ...text,
                ...mark([...span.opening, ...span.closing], {
                    class: CSS_CLASSES.STYLED_DELIMITER
                })
            ]
            : [...text, ...hideDelimiters(span), ...this.hideFormatting(span)];
    }

    /**
     * Obsidian does not recognize math within brackets. Math of several lines stays as
     * source, as CodeMirror does not let plugins replace line breaks.
     */
    private decorateMath(span: DocumentSpan): Range<Decoration>[] {
        const { from, to, opening, content } = span;
        const { doc } = this.view.state;
        if (content.length === 0 || to > doc.lineAt(from).to || this.hasToken(from, /math/)) {
            return exempt(span);
        }
        const source = doc.sliceString(content[0].from, content[0].to);
        const isDisplay = doc.sliceString(opening[0].from, opening[0].to).startsWith('$$');
        const widget = new InlineMathWidget(source, isDisplay, this.view, from);
        return [Decoration.replace({ widget }).range(from, to)];
    }

    /** Obsidian does not recognize the text of a link next to other brackets. */
    private decorateLink(span: DocumentSpan, isTouched: boolean): Range<Decoration>[] {
        // The parenthesis after the text starts the destination.
        const isNative = !this.hasToken(span.from, BRACKETED_TOKEN) &&
            this.hasToken(span.closing[0].from + 1, /url/);
        if (isNative) {
            return [
                ...mark(span.content, { class: CSS_CLASSES.STYLED_LINK }),
                ...exemptDelimiters(span)
            ];
        }
        return [
            ...mark(span.content, {
                class: CSS_CLASSES.STYLED_LINK,
                attributes: { [LINK_TARGET_ATTRIBUTE]: span.target ?? '' }
            }),
            ...(isTouched
                ? exemptDelimiters(span)
                : [...hideDelimiters(span), ...this.hideFormatting(span)])
        ];
    }

    private hideFormatting({ content }: DocumentSpan): Range<Decoration>[] {
        const hidden: Range<Decoration>[] = [];
        for (const { from, to } of content) {
            this.tree.iterate({
                from,
                to,
                enter: node => {
                    if (FORMATTING_TOKEN.test(node.type.name) && node.from >= from && node.to <= to) {
                        hidden.push(Decoration.replace({}).range(node.from, node.to));
                    }
                }
            });
        }
        return hidden;
    }

    /** Whether Obsidian's own parser gives the character at a position a matching token. */
    private hasToken(position: number, name: RegExp): boolean {
        let isMatch = false;
        this.tree.iterate({
            from: position,
            to: position + 1,
            enter: node => {
                isMatch ||= node.from <= position && node.to > position && name.test(node.type.name);
            }
        });
        return isMatch;
    }
}

function hideDelimiters({ opening, closing }: DocumentSpan): Range<Decoration>[] {
    return [...opening, ...closing].map(({ from, to }) =>
        Decoration.replace({}).range(from, to));
}

/** Styles do not apply to the source of other syntax, nor to notes. */
function exempt({ opening, content, closing }: DocumentSpan): Range<Decoration>[] {
    return mark([...opening, ...content, ...closing], { class: CSS_CLASSES.STYLED_EXEMPT });
}

function exemptDelimiters({ opening, closing }: DocumentSpan): Range<Decoration>[] {
    return mark([...opening, ...closing], { class: CSS_CLASSES.STYLED_EXEMPT });
}

function mark(
    ranges: DocumentRange[],
    spec: { class: string; attributes?: Record<string, string> }
): Range<Decoration>[] {
    return ranges.map(({ from, to }) => Decoration.mark(spec).range(from, to));
}
