import type { EditorView } from '@codemirror/view';

import { getReferenceContext } from '../../../src/live-preview/pipeline/context/referenceContext';

describe('getReferenceContext', () => {
    it('keeps one object for an editor, which has the latest labels', () => {
        const view = {} as EditorView;
        const shown = getReferenceContext({ view, exampleLabels: new Map(), rawToProcessed: new Map() });
        const exampleLabels = new Map([['a', 1]]);
        const fencedDivLabels = new Map();
        const latest = getReferenceContext({ view, exampleLabels, rawToProcessed: new Map(), fencedDivLabels });

        expect(latest).toBe(shown);
        expect(shown.exampleLabels).toBe(exampleLabels);
        expect(shown.fencedDivLabels).toBe(fencedDivLabels);
    });
});
