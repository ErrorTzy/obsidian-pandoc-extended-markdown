import { PlaceholderContext } from '../../../../src/shared/lists/placeholderContext';

describe('PlaceholderContext', () => {
    it.each([
        ['P(#first)', 'P1'],
        ['A(#x)B(#y)C(#z)', 'A1B2C3'],
        ['(#a)+(#b)+(#a)', '1+2+1'],
        ["(#Ben's argument)+(#Perry's argument)", '1+2'],
        ['(#a lot of spaces)', '1'],
        ["P(#good)'''", "P1'''"],
        ['Label123', 'Label123'],
        ['(good)', '(good)']
    ])('numbers the placeholders of %s', (label, expected) => {
        expect(new PlaceholderContext().processLabel(label)).toBe(expected);
    });

    it('numbers placeholders by their first labels', () => {
        const context = new PlaceholderContext();
        expect(['P(#a)', 'P(#c)', 'Q(#b)', 'P(#a)'].map(label => context.processLabel(label)))
            .toEqual(['P1', 'P2', 'Q3', 'P1']);
        expect(['P(#b)', 'Q(#b)', 'P(#c)'].map(label => context.getProcessedLabel(label)))
            .toEqual(['P3', 'Q3', 'P2']);
        expect(context.getPlaceholderNumber('b')).toBe(3);
        expect(context.getPlaceholderNumber('d')).toBeNull();
    });

    it('matches only exact base labels when resolving prime variations', () => {
        const context = new PlaceholderContext();
        context.processLabel("Theorem10'''");
        context.processLabel("Lemma1'''");
        expect(context.getProcessedLabel("Theorem10'")).toBe("Theorem10'");
        expect(context.getProcessedLabel('Theorem10')).toBe('Theorem10');
        expect(context.getProcessedLabel('Theorem1')).toBeNull();
        expect(context.getProcessedLabel('Theorem')).toBeNull();
        expect(context.getProcessedLabel('Lemma')).toBeNull();
    });

    it('never assigns numbers while looking up unknown references', () => {
        const context = new PlaceholderContext();
        context.processLabel('P1');
        expect(context.getProcessedLabel('P(#unknown)')).toBeNull();
        expect(context.getProcessedLabel('(#unknown)')).toBeNull();
        expect(context.processLabel('P(#first)')).toBe('P1');
    });
});
