import { setTooltip } from 'obsidian';

import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import type { CitationPart } from '../../../shared/utils/citationReader';
import { findCitations } from '../../../shared/utils/citations';
import { InlineTextMatch, InlineTextPiece, InlineTextProcessor, ReadingModeContext } from '../types';
import { OrderedRanges } from './textRanges';

export class FencedDivReferenceInlineProcessor implements InlineTextProcessor {
    name = 'fenced-div-reference';
    phase = 'inline' as const;
    priority = 315;
    private readonly parts = new WeakMap<InlineTextPiece['run'], OrderedRanges<CitationPart>>();

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableFencedDivs !== false &&
            context.config.enableFencedDivExtras !== false;
    }

    findMatches(text: string, { run, start }: InlineTextPiece, context: ReadingModeContext): InlineTextMatch[] {
        const labels = context.counters.fencedDivLabels;
        if (labels.size === 0) {
            return [];
        }
        // A citation can begin in the text before a node, and end after it.
        const parts = this.parts.get(run) ?? new OrderedRanges(
            findCitations(run.text, key => labels.has(key), run).flatMap(citation => citation.parts));
        this.parts.set(run, parts);
        return parts.getInPiece(start, text.length).map(({ key, isStart, ...part }) => ({
            start: part.start,
            end: part.end,
            type: 'fenced-div-ref',
            data: {
                label: isStart ? key : undefined,
                text: isStart ? part.text : '',
                source: text.slice(part.start, part.end),
                keys: part.keys.join(' ')
            }
        }));
    }

    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node {
        const label = getStringData(match, 'label');
        const span = document.createElement('span');
        span.dataset.source = getStringData(match, 'source');
        span.dataset.pandocDivKeys = getStringData(match, 'keys');
        if (label === '') {
            span.className = CSS_CLASSES.FENCED_DIV_CITATION_TEXT;
            span.textContent = getStringData(match, 'text');
        } else {
            span.className = CSS_CLASSES.FENCED_DIV_REFERENCE;
            span.dataset.pandocDivRef = label;
            showFencedDivReference(span, context.counters.fencedDivLabels.get(label));
        }
        return span;
    }

    process(): void {
        return;
    }
}

/** Show the title of a div in a reference to it, and its content in the tooltip. */
export function showFencedDivReference(
    span: HTMLElement,
    reference: Pick<FencedDivReference, 'referenceText' | 'content'> | undefined
): void {
    const text = reference?.referenceText || 'Div';
    if (span.textContent !== text) {
        span.textContent = text;
    }
    if (reference?.content) {
        setTooltip(span, reference.content, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
    }
}

function getStringData(match: InlineTextMatch, key: string): string {
    const value = match.data?.[key];
    return typeof value === 'string' ? value : '';
}
