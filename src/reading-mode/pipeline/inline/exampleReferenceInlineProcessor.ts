import { ListPatterns } from '../../../shared/patterns';
import { createExampleReference } from '../../features/example-lists/exampleReferences';
import { InlineTextMatch, InlineTextPiece, InlineTextProcessor, ReadingModeContext } from '../types';

export class ExampleReferenceInlineProcessor implements InlineTextProcessor {
    name = 'example-reference';
    phase = 'inline' as const;
    priority = 310;

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableExampleLists !== false;
    }

    findMatches(text: string, _piece: InlineTextPiece, context: ReadingModeContext): InlineTextMatch[] {
        return ListPatterns.findExampleReferences(text)
            .filter(match => match.index !== undefined)
            .filter(match => context.renderContext.getExampleNumber?.(match[1]) !== undefined)
            .map(match => ({
                start: match.index!,
                end: match.index! + match[0].length,
                type: 'example-ref',
                data: {
                    label: match[1]
                }
            }));
    }

    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node {
        const label = getStringData(match, 'label');
        return createExampleReference(label, context.renderContext) ??
            document.createTextNode(`(@${label})`);
    }

    process(): void {
        return;
    }
}

function getStringData(match: InlineTextMatch, key: string): string {
    const value = match.data?.[key];
    return typeof value === 'string' ? value : '';
}
