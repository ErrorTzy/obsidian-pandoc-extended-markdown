import { ListPatterns } from '../../../shared/patterns';
import { createLabelReference } from '../../features/custom-labels/labelElements';
import { InlineTextMatch, InlineTextPiece, InlineTextProcessor, ReadingModeContext } from '../types';

export class CustomLabelReferenceInlineProcessor implements InlineTextProcessor {
    name = 'custom-label-reference';
    phase = 'inline' as const;
    priority = 340;

    isEnabled(context: ReadingModeContext): boolean {
        return Boolean(context.config.enableCustomLabelLists);
    }

    findMatches(text: string, _piece: InlineTextPiece, { labels }: ReadingModeContext): InlineTextMatch[] {
        return ListPatterns.findCustomLabelReferences(text).flatMap(match => {
            const [source, rawLabel] = match;
            const start = match.index ?? 0;
            const label = labels.getLabel(rawLabel);
            return label === null ? [] : [{
                start,
                end: start + source.length,
                type: 'custom-label-ref',
                data: { rawLabel, label }
            }];
        });
    }

    createReplacement(match: InlineTextMatch): Node {
        return createLabelReference(getStringData(match, 'rawLabel'), getStringData(match, 'label'));
    }

    process(): void {
        return;
    }
}

function getStringData(match: InlineTextMatch, key: string): string {
    const value = match.data?.[key];
    return typeof value === 'string' ? value : '';
}
