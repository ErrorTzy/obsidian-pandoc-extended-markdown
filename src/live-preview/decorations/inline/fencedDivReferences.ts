import type { WidgetType } from '@codemirror/view';
import type { CitationPart } from '../../../shared/inline/citationReader';
import type { DecorationContext, InlineMatch, InlineMatcher } from '../types';

import { syntaxTree } from '@codemirror/language';
import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { isFencedDivExtrasEnabled } from '../../../shared/types/settingsTypes';
import { findCitations } from '../../../shared/inline/citations';
import { findBracketedFormatting } from '../../textStyles/bracketedFormatting';
import { ReferenceWidget } from '../../widgets/ReferenceWidget';
import { TextWidget } from '../../widgets/textWidgets';
import { showsSource } from '../selection';
import { replaceText } from './replaceText';

/** Finds the citations of fenced divs, as in `see @thm` and `[see @thm; @lem, p. 3]`. */
export const findFencedDivReferences: InlineMatcher = (text, offset, context) => {
    const { labels } = context.scan.fencedDivs;
    if (labels.size === 0 || !isFencedDivExtrasEnabled(context.settings)) {
        return [];
    }
    return findCitations(text, key => labels.has(key)).flatMap(({ start, end, parts }) => {
        // The cursor shows the source of the whole citation, and not only that around it.
        if (showsSource(context.view, offset + start, offset + end)) {
            return [];
        }
        return [
            ...parts.length > 1 ? styleText(offset + start, offset + end, context) : [],
            ...parts.map(part => ({
                from: offset + part.start,
                to: offset + part.end,
                decoration: replaceText(createWidget(part, context))
            }))
        ];
    });
};

/** Obsidian styles text in brackets like a link, and shows the marks of its formatting. */
function styleText(from: number, to: number, { view }: DecorationContext): InlineMatch[] {
    return [
        {
            from,
            to,
            decoration: Decoration.mark({ class: CSS_CLASSES.STYLED_TEXT }),
            isStyle: true,
            canIncludeCode: true
        },
        ...findBracketedFormatting(syntaxTree(view.state), from, to)
            .map(mark => ({ ...mark, decoration: replaceText(), canIncludeCode: true }))
    ];
}

function createWidget({ key, text }: CitationPart, { preview, scan }: DecorationContext): WidgetType | undefined {
    const reference = key === undefined ? undefined : scan.fencedDivs.labels.get(key);
    if (!reference) {
        return text === '' ? undefined : new TextWidget(text, CSS_CLASSES.FENCED_DIV_CITATION_TEXT);
    }
    return new ReferenceWidget(
        reference.referenceText,
        reference.content,
        { className: CSS_CLASSES.FENCED_DIV_REFERENCE, dataset: { pandocDivRef: reference.label } },
        preview
    );
}
