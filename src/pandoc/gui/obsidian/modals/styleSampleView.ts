import type { SampleRun, StyleSample } from '../../../core';

const TAGS: Record<string, keyof HTMLElementTagNameMap> = { b: 'strong', i: 'em', s: 'sup' };

/** Shows a citation in the text, and also its entry in the list unless `isShort`. */
export function renderStyleSample(container: HTMLElement, sample: StyleSample, isShort = false): void {
    renderRuns(container.createSpan({ cls: 'pem-pandoc-style-sample' }), sample.citation);
    if (!isShort) renderRuns(container.createSpan({ cls: 'pem-pandoc-style-sample is-entry' }), sample.entry);
}

function renderRuns(container: HTMLElement, runs: SampleRun[]): void {
    for (const run of runs) {
        const [text, marks] = typeof run === 'string' ? [run, ''] : run;
        let element = container;
        for (const mark of marks) {
            element = mark in TAGS ?
                element.createEl(TAGS[mark]) :
                element.createSpan({ cls: 'pem-pandoc-style-small-caps' });
        }
        element.appendText(text);
    }
}
