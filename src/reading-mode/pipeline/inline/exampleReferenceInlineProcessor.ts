import type { ExampleReference } from '../../../shared/utils/citationReader';
import { findExampleReferences } from '../../../shared/utils/citations';
import { createExampleReference } from '../../features/example-lists/exampleReferences';
import { InlineTextMatch, InlineTextPiece, InlineTextProcessor, ReadingModeContext } from '../types';
import { getRangesInPiece } from './textRanges';

export class ExampleReferenceInlineProcessor implements InlineTextProcessor {
    name = 'example-reference';
    phase = 'inline' as const;
    priority = 310;
    private readonly references = new WeakMap<InlineTextPiece['run'], ExampleReference[]>();

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableExampleLists !== false;
    }

    findMatches(text: string, { run, start }: InlineTextPiece, context: ReadingModeContext): InlineTextMatch[] {
        if (!text.includes('@')) {
            return [];
        }
        const { fencedDivLabels } = context.counters;
        const references = this.references.get(run) ??
            findExampleReferences(run.text, key => fencedDivLabels.has(key), run);
        this.references.set(run, references);
        return getRangesInPiece(references, start, text.length)
            .filter(({ label }) => context.renderContext.getExampleNumber?.(label) !== undefined)
            .map(({ label, ...range }) => ({
                start: range.start,
                end: range.end,
                type: 'example-ref',
                data: { label, source: text.slice(range.start, range.end) }
            }));
    }

    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node {
        const source = getStringData(match, 'source');
        return createExampleReference(getStringData(match, 'label'), source, context.renderContext) ??
            document.createTextNode(source);
    }

    process(): void {
        return;
    }
}

function getStringData(match: InlineTextMatch, key: string): string {
    const value = match.data?.[key];
    return typeof value === 'string' ? value : '';
}
