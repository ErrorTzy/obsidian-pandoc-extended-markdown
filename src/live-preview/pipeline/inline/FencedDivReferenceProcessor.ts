import { syntaxTree } from '@codemirror/language';
import { Decoration } from '@codemirror/view';
import { CSS_CLASSES } from '../../../core/constants';
import { isFencedDivExtrasEnabled } from '../../../shared/types/settingsTypes';
import { findCitations } from '../../../shared/utils/citations';
import { getRegionCursorPosition } from '../../../shared/utils/cursorUtils';
import { findBracketedFormatting } from '../../textStyles/bracketedFormatting';
import { FencedDivCitationTextWidget, FencedDivReferenceWidget } from '../../widgets';
import { ContentRegion, InlineMatch, InlineProcessor, ProcessingContext } from '../types';

/** The type of the matches for whole citations. */
const CITATION = 'fenced-div-citation';

export class FencedDivReferenceProcessor implements InlineProcessor {
    name = 'fenced-div-reference';
    priority = 12;
    supportedRegions = new Set(['list-content', 'definition-content', 'paragraph', 'normal', 'fenced-div-content']);

    findMatches(text: string, region: ContentRegion, context: ProcessingContext): InlineMatch[] {
        const labels = context.fencedDivLabels;
        if (!labels || labels.size === 0 || !isFencedDivExtrasEnabled(context.settings)) {
            return [];
        }
        const cursor = getRegionCursorPosition(context, region);
        // The cursor shows the source of the whole citation, and not only that around it.
        return findCitations(text, key => labels.has(key))
            .filter(({ start, end }) => cursor < start || cursor > end)
            .flatMap(({ start, end, parts }) => [
                ...parts.length > 1 ? this.styleText(start, end, region, context) : [],
                ...parts.map(part => ({
                    from: part.start,
                    to: part.end,
                    type: 'fenced-div-ref',
                    data: { label: part.key, text: part.text, rawText: text.slice(part.start, part.end), region }
                }))
            ]);
    }

    /** Obsidian styles text in brackets like a link, and shows the marks of its formatting. */
    private styleText(
        start: number,
        end: number,
        region: ContentRegion,
        { view }: ProcessingContext
    ): InlineMatch[] {
        const marks = findBracketedFormatting(syntaxTree(view.state), region.from + start, region.from + end);
        return [
            { from: start, to: end, type: CITATION, isStyle: true, canIncludeCode: true, data: {} },
            ...marks.map(({ from, to }) => ({
                from: from - region.from,
                to: to - region.from,
                type: 'fenced-div-ref',
                canIncludeCode: true,
                data: { text: '', region }
            }))
        ];
    }

    createDecoration({ data, from, type }: InlineMatch, context: ProcessingContext): Decoration {
        if (type === CITATION) {
            return Decoration.mark({ class: CSS_CLASSES.STYLED_TEXT });
        }
        const region = data.region as ContentRegion | undefined;
        const position = from + (region?.from ?? 0);
        const widget = data.label === undefined
            ? this.createTextWidget(data.text ?? '', position, context)
            : this.createReferenceWidget(data.label, position, context);
        return Decoration.replace({ widget, inclusive: false });
    }

    private createTextWidget(
        text: string,
        position: number,
        { view }: ProcessingContext
    ): FencedDivCitationTextWidget | undefined {
        return text === '' ? undefined : new FencedDivCitationTextWidget(text, view, position);
    }

    private createReferenceWidget(
        label: string,
        position: number,
        { app, component, fencedDivLabels, view }: ProcessingContext
    ): FencedDivReferenceWidget {
        const reference = fencedDivLabels?.get(label);
        return new FencedDivReferenceWidget(
            reference?.referenceText || 'Div', label, reference?.content, view, position, app, component);
    }
}
