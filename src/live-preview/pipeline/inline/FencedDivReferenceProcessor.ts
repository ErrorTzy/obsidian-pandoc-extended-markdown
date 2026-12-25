import { Decoration } from '@codemirror/view';
import { isFencedDivExtrasEnabled } from '../../../shared/types/settingsTypes';
import { findCitations } from '../../../shared/utils/citations';
import { getRegionCursorPosition } from '../../../shared/utils/cursorUtils';
import { FencedDivReferenceWidget } from '../../widgets';
import { ContentRegion, InlineMatch, InlineProcessor, ProcessingContext } from '../types';

export class FencedDivReferenceProcessor implements InlineProcessor {
    name = 'fenced-div-reference';
    priority = 12;
    supportedRegions = new Set(['list-content', 'definition-content', 'paragraph', 'normal', 'fenced-div-content']);

    findMatches(text: string, region: ContentRegion, context: ProcessingContext): InlineMatch[] {
        const matches: InlineMatch[] = [];
        if (!isFencedDivExtrasEnabled(context.settings)) {
            return matches;
        }

        const labels: Map<string, unknown> = context.fencedDivLabels || new Map<string, unknown>();
        if (labels.size === 0) {
            return matches;
        }
        const regionCursorPos = getRegionCursorPosition(context, region);

        for (const { start: refStart, end: refEnd, key: label } of findCitations(text)) {
            if (!labels.has(label)) {
                continue;
            }
            const cursorInRef = regionCursorPos >= refStart && regionCursorPos <= refEnd;

            if (!cursorInRef) {
                matches.push({
                    from: refStart,
                    to: refEnd,
                    type: 'fenced-div-ref',
                    data: {
                        label,
                        rawText: text.slice(refStart, refEnd),
                        region
                    }
                });
            }
        }

        return matches;
    }

    createDecoration(match: InlineMatch, context: ProcessingContext): Decoration {
        const label = typeof match.data.label === 'string' ? match.data.label : '';
        const reference = context.fencedDivLabels?.get(label);
        const region = match.data.region as ContentRegion | undefined;
        const absolutePosition = match.from + (region?.from || 0);

        return Decoration.replace({
            widget: new FencedDivReferenceWidget(
                reference?.referenceText || 'Div',
                label,
                reference?.content,
                context.view,
                absolutePosition,
                context.app,
                context.component
            ),
            inclusive: false
        });
    }
}
