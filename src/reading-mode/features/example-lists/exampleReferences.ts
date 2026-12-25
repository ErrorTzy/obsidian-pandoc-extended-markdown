import { setTooltip } from 'obsidian';

import type { ExampleReference } from '../../../shared/inline/citationReader';
import type { InlineSyntax, InlineTextRun } from '../../pipeline/inline/inlineReplacement';
import type { ExampleNumbering } from './exampleNumbering';

import { CSS_CLASSES, DECORATION_STYLES } from '../../../core/constants';
import { findExampleReferences, formatExampleNumber } from '../../../shared/inline/citations';
import { getRangesInPiece } from '../../pipeline/inline/textRanges';

/** The references in the text around a node, which decides what they are. */
const referencesOfRuns = new WeakMap<InlineTextRun, ExampleReference[]>();

/** References to examples, as in `(@label)`. */
export const exampleReferences: InlineSyntax = {
    isEnabled: ({ config }) => config.enableExampleLists,
    findMatches: ({ text, run, start }, { divLabels, examples }) => {
        if (!text.includes('@')) {
            return [];
        }
        const references = referencesOfRuns.get(run) ??
            findExampleReferences(run.text, key => divLabels.has(key), run);
        referencesOfRuns.set(run, references);
        return getRangesInPiece(references, start, text.length).flatMap(range => {
            const number = examples.getNumber(range.label);
            return number === undefined ? [] : [{
                start: range.start,
                end: range.end,
                createNode: () => createExampleReference(
                    range.label, text.slice(range.start, range.end), number, examples)
            }];
        });
    }
};

function createExampleReference(
    label: string,
    source: string,
    number: number,
    examples: ExampleNumbering
): HTMLElement {
    const span = document.createElement('span');
    span.className = CSS_CLASSES.EXAMPLE_REF;
    span.dataset.exampleRef = label;
    span.dataset.source = source;
    showExample(span, number, examples.getContent(label));
    return span;
}

/** Update references whose examples have changed, or show their source if there is none anymore. */
export function updateExampleReferences(
    references: readonly HTMLElement[],
    examples: ExampleNumbering
): void {
    references.forEach(span => {
        const label = span.dataset.exampleRef ?? '';
        const number = examples.getNumber(label);
        if (number === undefined) {
            span.replaceWith(span.dataset.source ?? `(@${label})`);
        } else {
            showExample(span, number, examples.getContent(label));
        }
    });
}

function showExample(span: HTMLElement, number: number, content: string | undefined): void {
    span.textContent = formatExampleNumber(number, span.dataset.source?.startsWith('(') !== false);
    if (content) {
        setTooltip(span, content, { delay: DECORATION_STYLES.TOOLTIP_DELAY_MS });
    } else {
        span.removeAttribute('aria-label');
    }
}
