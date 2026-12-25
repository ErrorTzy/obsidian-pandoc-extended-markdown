import { ReferenceContext, replaceReferences } from '../../../../src/shared/rendering/references';
import { DocumentLabels } from '../../../../src/shared/document/documentLabels';

describe('replaceReferences', () => {
    const labels = DocumentLabels.ofItems(['P(#a)', 'P(#b)', 'L']);
    const references: ReferenceContext = {
        getExampleNumber: label => label === 'a' ? 1 : undefined,
        getCustomLabel: rawLabel => labels.getLabel(rawLabel),
        getDivReference: id => id === 'prop:a' ? 'Proposition 1' : undefined
    };

    it.each([
        ['examples', '(@a) is *1*, but (@b)', '(1) is *1*, but (@b)'],
        ['custom labels', '{::P(#a)} and {::P(#b)}, not {::Q}', '(P1) and (P2), not {::Q}'],
        ['variants of custom labels', "{::P(#a)'} and {::(#a)+(#b)}", "(P1') and (1+2)"],
        ['fenced divs', 'See @prop:a and @missing.', 'See Proposition 1 and @missing.'],
        ['all kinds', 'See (@a), {::L}, and @prop:a', 'See (1), (L), and Proposition 1']
    ])('replaces references to %s', (_name, source, expected) => {
        expect(replaceReferences(source, references)).toBe(expected);
    });

    it('leaves references in code, formulas, and after a backslash alone', () => {
        const source = '`{::L}` $x {::L}$ \\{::L} `(@a)` `@prop:a`';
        expect(replaceReferences(source, references)).toBe(source);
    });
});
