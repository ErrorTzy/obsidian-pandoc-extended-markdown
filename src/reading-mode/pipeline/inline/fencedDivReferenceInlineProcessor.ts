import { setTooltip } from 'obsidian';

import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import { Citation, findCitations } from '../../../shared/utils/citations';
import { InlineTextMatch, InlineTextPiece, InlineTextProcessor, ReadingModeContext } from '../types';

export class FencedDivReferenceInlineProcessor implements InlineTextProcessor {
    name = 'fenced-div-reference';
    phase = 'inline' as const;
    priority = 315;
    private readonly citations = new WeakMap<InlineTextPiece['run'], Citation[]>();

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableFencedDivs !== false &&
            context.config.enableFencedDivExtras !== false;
    }

    findMatches(text: string, { run, start }: InlineTextPiece, context: ReadingModeContext): InlineTextMatch[] {
        const labels = context.counters.fencedDivLabels;
        if (labels.size === 0 || !text.includes('@')) {
            return [];
        }
        // Brackets around a citation can begin in the text before a node, and end after it.
        const citations = this.citations.get(run) ?? findCitations(run.text, false);
        this.citations.set(run, citations);
        return citations
            .filter(({ key, ...citation }) => labels.has(key) &&
                citation.start >= start && citation.end <= start + text.length)
            .map(({ key, ...citation }) => ({
                start: citation.start - start,
                end: citation.end - start,
                type: 'fenced-div-ref',
                data: { label: key, source: text.slice(citation.start - start, citation.end - start) }
            }));
    }

    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node {
        const label = getStringData(match, 'label');
        const reference = context.counters.fencedDivLabels.get(label);
        const span = document.createElement('span');
        span.className = CSS_CLASSES.FENCED_DIV_REFERENCE;
        span.dataset.pandocDivRef = label;
        span.dataset.source = getStringData(match, 'source');
        showFencedDivReference(span, reference);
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
