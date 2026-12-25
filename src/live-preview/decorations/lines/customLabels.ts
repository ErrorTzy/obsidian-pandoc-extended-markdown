import type { Line, Range } from '@codemirror/state';
import type { ListItem } from '../../document/documentLines';
import type { LabelItem } from '../../../shared/document/documentLabels';
import type { DecorationContext, LineDecorator } from '../types';

import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { ListPatterns } from '../../../shared/patterns';
import { DuplicateLabelWidget, ListMarkerWidget } from '../../widgets/listMarkerWidgets';
import { TextWidget } from '../../widgets/textWidgets';
import { showsSource } from '../selection';
import { replaceMarker } from './listItem';

const OPENING = '{::';
const BRACKET = Decoration.mark({
    class: `${CSS_CLASSES.CM_FORMATTING} ${CSS_CLASSES.CM_FORMATTING_LIST} ${CSS_CLASSES.PANDOC_LIST_MARKER}`
});

/**
 * Renders the markers of custom labels. That of `{::P(#a)}` is
 * - `(P1)` while the cursor is somewhere else,
 * - `{::P1}` while it is in the text of the item, to tell where the number comes from, and
 * - the source while it is in the marker, where only the other placeholders are numbers.
 */
export const decorateCustomLabel: LineDecorator = (line, { item }, context) => {
    const label = item?.kind === 'label' ? context.scan.labels.getAt(line.number - 1) : null;
    if (!item || !label) {
        return [];
    }
    const { scan: { labels }, view } = context;
    const markerEnd = line.from + item.markerEnd;
    if (showsSource(view, line.from + item.markerStart, markerEnd, true)) {
        return decorateSource(line, item, label, context);
    }
    const first = labels.getLabeled(label.label);
    if (first && first !== label) {
        return replaceMarker(line, item, new DuplicateLabelWidget(item.marker, first.line + 1, first.content), view);
    }
    // Right behind the marker, as after typing it, the cursor could be in either of the two.
    const isInText = markerEnd < line.to && showsSource(view, markerEnd + 1, line.to);
    return label.label !== label.rawLabel && isInText
        ? decorateNumberedSource(line, item, label)
        : replaceMarker(line, item, new ListMarkerWidget(`(${label.label})`, item.level), view);
};

function decorateNumberedSource(line: Line, item: ListItem, { label }: LabelItem): Range<Decoration>[] {
    const { end, start } = getLabelRange(line, item);
    const widget = new TextWidget(
        label, `${CSS_CLASSES.CM_FORMATTING} ${CSS_CLASSES.CM_FORMATTING_LIST} ${CSS_CLASSES.PANDOC_LIST_MARKER}`);
    return [
        ...decorateBrackets(start, end),
        Decoration.replace({ widget, inclusive: false }).range(start, end)
    ];
}

function decorateSource(
    line: Line,
    item: ListItem,
    { rawLabel }: LabelItem,
    { scan: { labels }, view }: DecorationContext
): Range<Decoration>[] {
    const { end, start } = getLabelRange(line, item);
    const placeholders = [...rawLabel.matchAll(ListPatterns.PLACEHOLDER_PATTERN)].map(match => {
        const [source, name] = match;
        const from = start + (match.index ?? 0);
        const to = from + source.length;
        const number = String(labels.placeholders.getPlaceholderNumber(name));
        const decoration = showsSource(view, from, to)
            ? Decoration.mark({ class: CSS_CLASSES.CUSTOM_LABEL_PLACEHOLDER })
            : Decoration.replace({
                widget: new TextWidget(number, CSS_CLASSES.INLINE_PLACEHOLDER_NUMBER),
                inclusive: false
            });
        return decoration.range(from, to);
    });
    return [...decorateBrackets(start, end), ...placeholders];
}

function decorateBrackets(start: number, end: number): Range<Decoration>[] {
    return [BRACKET.range(start - OPENING.length, start), BRACKET.range(end, end + 1)];
}

/** Get where the label starts and ends in the document. */
function getLabelRange({ from }: Line, { marker, markerStart }: ListItem): { start: number; end: number } {
    return {
        start: from + markerStart + OPENING.length,
        end: from + markerStart + marker.length - 1
    };
}
