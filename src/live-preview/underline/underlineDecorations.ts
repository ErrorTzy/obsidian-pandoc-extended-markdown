/**
 * Decorates underlined text. The text itself is only marked, so that Obsidian and
 * the processing pipeline keep rendering what is nested in it.
 */
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Range } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView } from '@codemirror/view';

import type { PandocExtendedMarkdownSettings } from '../../core/settings';
import type { DocumentRange, DocumentSpan } from '../../shared/underline/documentSpans';

import { CSS_CLASSES } from '../../core/constants';

import { getProcessingRange } from '../pipeline/context/processingRange';
import { scanUnderlines } from '../scanners/underlineScanner';
import { InlineMathWidget } from '../widgets';

/** Holds the destination of a link which this plugin opens. */
export const LINK_TARGET_ATTRIBUTE = 'data-pem-href';

const PARSE_TIMEOUT_MS = 20;
/** Obsidian gives every token in brackets this name, unless it reads them as a link. */
const BRACKETED_TOKEN = /hmd-barelink/;
/** Obsidian hides these characters, except in brackets. */
const FORMATTING_TOKEN =
    /^(?=.*hmd-barelink).*formatting-(?:strong|em|strikethrough|highlight|code|escape)(?![a-z])/;

export function createUnderlineDecorations(
    view: EditorView,
    settings: PandocExtendedMarkdownSettings
): DecorationSet {
    const spans = scanUnderlines(view.state.doc, settings);
    if (spans.length === 0) {
        return Decoration.none;
    }
    const { renderRanges } = getProcessingRange(view);
    const visible = spans.filter(({ from, to }) =>
        renderRanges.some(range => to > range.from && from < range.to));
    if (visible.length === 0) {
        return Decoration.none;
    }
    const builder = new UnderlineDecorationBuilder(view, Math.max(...visible.map(({ to }) => to)));
    return Decoration.set(visible.flatMap(span => builder.decorate(span)), true);
}

class UnderlineDecorationBuilder {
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
            case 'underline':
                return this.decorateUnderline(span, isTouched);
            case 'math':
                return isTouched ? [] : this.decorateMath(span);
            case 'link':
                return this.decorateLink(span, isTouched);
            case 'wikilink':
                return isTouched ? [] : hideDelimiters(span);
        }
    }

    private decorateUnderline(span: DocumentSpan, isTouched: boolean): Range<Decoration>[] {
        const classes = span.inLink
            ? `${CSS_CLASSES.UNDERLINE} ${CSS_CLASSES.UNDERLINE_IN_LINK}`
            : CSS_CLASSES.UNDERLINE;
        const text = mark(span.content, { class: classes });
        return isTouched
            ? [
                ...text,
                ...mark([...span.opening, ...span.closing], {
                    class: CSS_CLASSES.UNDERLINE_DELIMITER
                })
            ]
            : [...text, ...hideDelimiters(span), ...this.hideFormatting(span)];
    }

    /** Obsidian does not recognize math within brackets. */
    private decorateMath({ from, to, opening, content }: DocumentSpan): Range<Decoration>[] {
        if (content.length !== 1 || this.hasToken(from, /math/)) {
            return [];
        }
        const { doc } = this.view.state;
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
            return mark(span.content, { class: CSS_CLASSES.UNDERLINE_LINK });
        }
        return [
            ...mark(span.content, {
                class: CSS_CLASSES.UNDERLINE_LINK,
                attributes: { [LINK_TARGET_ATTRIBUTE]: span.target ?? '' }
            }),
            ...(isTouched ? [] : [...hideDelimiters(span), ...this.hideFormatting(span)])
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

function mark(
    ranges: DocumentRange[],
    spec: { class: string; attributes?: Record<string, string> }
): Range<Decoration>[] {
    return ranges.map(({ from, to }) => Decoration.mark(spec).range(from, to));
}
