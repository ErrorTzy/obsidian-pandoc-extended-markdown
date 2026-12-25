import type { EditorView } from '@codemirror/view';

import type { FencedDivReference } from '../../../src/shared/types/fencedDivTypes';

import { getReferenceContext } from '../../../src/live-preview/pipeline/context/referenceContext';
import { DocumentLabels } from '../../../src/shared/utils/documentLabels';

describe('getReferenceContext', () => {
    const { placeholders: placeholderContext } = DocumentLabels.ofItems(['P(#a)', 'P(#b)']);

    it('keeps one object for an editor, which has the latest labels', () => {
        const view = {} as EditorView;
        const shown = getReferenceContext({ view, exampleLabels: new Map(), placeholderContext });
        const latest = getReferenceContext({
            view,
            exampleLabels: new Map([['a', 1]]),
            placeholderContext,
            fencedDivLabels: new Map([['thm', { referenceText: 'Theorem 1' } as FencedDivReference]])
        });

        expect(latest).toBe(shown);
        expect(shown.getExampleNumber('a')).toBe(1);
        expect(shown.getCustomLabel("P(#b)'")).toBe("P2'");
        expect(shown.getDivReference('thm')).toBe('Theorem 1');
    });
});
