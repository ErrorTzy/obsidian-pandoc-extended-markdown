import { setTooltip } from 'obsidian';

import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import { resolveFencedDivLabel } from '../../../shared/utils/fencedDivReferenceMetadata';
import { InlineTextMatch, InlineTextProcessor, ReadingModeContext } from '../types';

const PANDOC_CITATION_REFERENCE = /@([^\s,;)\]}]+)/g;

export class FencedDivReferenceInlineProcessor implements InlineTextProcessor {
    name = 'fenced-div-reference';
    phase = 'inline' as const;
    priority = 315;

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableFencedDivs !== false &&
            context.config.enableFencedDivExtras !== false;
    }

    findMatches(text: string, _node: Text, context: ReadingModeContext): InlineTextMatch[] {
        const matches: InlineTextMatch[] = [];
        let match: RegExpExecArray | null;
        const labels = context.counters.fencedDivLabels;

        PANDOC_CITATION_REFERENCE.lastIndex = 0;
        while ((match = PANDOC_CITATION_REFERENCE.exec(text)) !== null) {
            const label = resolveFencedDivLabel(match[1], labels);
            if (!label) {
                continue;
            }

            matches.push({
                start: match.index,
                end: match.index + label.length + 1,
                type: 'fenced-div-ref',
                data: { label }
            });
        }

        return matches;
    }

    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node {
        const label = getStringData(match, 'label');
        const reference = context.counters.fencedDivLabels.get(label);
        const span = document.createElement('span');
        span.className = CSS_CLASSES.FENCED_DIV_REFERENCE;
        span.dataset.pandocDivRef = label;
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
