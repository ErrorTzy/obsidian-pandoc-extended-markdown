import type { FencedDivReference } from '../../../src/shared/types/fencedDivTypes';

import { replaceReferences } from '../../../src/shared/rendering/references';

describe('replaceReferences', () => {
    const fencedDivLabels = new Map([
        ['prop:a', { referenceText: 'Proposition 1' } as FencedDivReference]
    ]);

    it('replaces references to examples with their numbers', () => {
        expect(replaceReferences('(@a) is *1*', { exampleLabels: new Map([['a', 1]]) })).toBe('(1) is *1*');
    });

    it('replaces references to custom labels', () => {
        const rawToProcessed = new Map([['P(#a)', 'P1'], ['P(#b)', 'P2']]);
        expect(replaceReferences('{::P(#a)} refers to item {::P(#b)}', { rawToProcessed }))
            .toBe('P1 refers to item P2');
    });

    it('replaces citations of fenced divs, and leaves unknown keys alone', () => {
        expect(replaceReferences('See @prop:a and @missing.', { fencedDivLabels }))
            .toBe('See Proposition 1 and @missing.');
    });

    it('replaces all kinds of references in one text', () => {
        const references = {
            exampleLabels: new Map([['example', 42]]),
            rawToProcessed: new Map([['LABEL', 'L1']]),
            fencedDivLabels
        };
        expect(replaceReferences('See (@example), {::LABEL}, and @prop:a', references))
            .toBe('See (42), L1, and Proposition 1');
    });
});
