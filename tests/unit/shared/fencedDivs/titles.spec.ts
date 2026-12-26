import { FencedDivTypeCounters, createFencedDivTitles } from '../../../../src/shared/fencedDivs/titles';

describe('createFencedDivTitles', () => {
    const createTitles = (
        title: string,
        classes: string[],
        counters: FencedDivTypeCounters = new Map()
    ) => createFencedDivTitles(title, classes, counters);

    it('renders titles without placeholders without numbering', () => {
        const result = createTitles('Warning', ['warning']);

        expect(result).toMatchObject({
            referenceText: 'Warning',
            blockTitleText: 'Warning'
        });
    });

    it('replaces placeholders at the front and back of titles', () => {
        const counters: FencedDivTypeCounters = new Map();

        expect(createTitles('Theorem &', ['theorem'], counters).referenceText).toBe('Theorem 1');
        expect(createTitles('& Theorem', ['theorem'], counters).referenceText).toBe('2 Theorem');
    });

    it('advances and resets hierarchical placeholder counters by title stem', () => {
        const counters: FencedDivTypeCounters = new Map();

        expect(createTitles('Case &', ['case'], counters).referenceText).toBe('Case 1');
        expect(createTitles('Case &.&', ['case'], counters).referenceText).toBe('Case 1.1');
        expect(createTitles('Case &.&', ['case'], counters).referenceText).toBe('Case 1.2');
        expect(createTitles('Case &', ['case'], counters).referenceText).toBe('Case 2');
        const deepCase = createTitles('Case &.&.&', ['case'], counters);

        expect(deepCase.referenceText).toBe('Case 2.1.1');
    });

    it('uses only the first unescaped placeholder group', () => {
        const counters: FencedDivTypeCounters = new Map();

        expect(createTitles('AT\\&T-&.&', ['case'], counters).referenceText).toBe('AT&T-1.1');
        expect(createTitles('&-&', ['case'], counters).referenceText).toBe('1-&');
    });

    it('synthesizes title templates from readable shorthand classes', () => {
        expect(createTitles('Case &.&', ['Case', '&.&']).referenceText).toBe('Case 1.1');
        expect(createTitles('& Note', ['&', 'Note']).referenceText).toBe('1 Note');
        expect(createTitles('Case &.&', ['Case_&.&']).referenceText).toBe('Case 1.1');
    });

    it('capitalizes each word of a class, but no letter within a word', () => {
        expect(createTitles('', ['main-theorem']).referenceText).toBe('Main Theorem');
        expect(createTitles('', ["euler's_2nd-élan"]).referenceText).toBe("Euler's 2nd Élan");
        expect(createTitles('', ['a-b-c']).referenceText).toBe('A B C');
    });

    it('keeps ampersands literal when no-num is present', () => {
        const result = createTitles('AT&T Warning', ['warning', 'no-num']);

        expect(result).toMatchObject({
            referenceText: 'AT&T Warning',
            blockTitleText: 'AT&T Warning'
        });
    });

    it('keeps placeholder text literal when no-num is present', () => {
        const result = createTitles('Case &.&', ['Case', '&.&', 'no-num']);

        expect(result).toMatchObject({
            referenceText: 'Case &.&',
            blockTitleText: 'Case &.&'
        });
    });

    it('does not invent numbering or a block title for id-only divs', () => {
        const result = createTitles('', []);

        expect(result).toMatchObject({
            referenceText: 'Div',
            blockTitleText: ''
        });
    });

    it('counts titles in other scripts separately', () => {
        const counters: FencedDivTypeCounters = new Map();
        const show = (title: string) => createTitles(title, [], counters).referenceText;

        expect(['定理 &', '引理 &', '定理（&）', 'Théorème &', 'Theoreme &'].map(show))
            .toEqual(['定理 1', '引理 1', '定理（2）', 'Théorème 1', 'Theoreme 1']);
    });

    it('counts all titles without text together, whatever their class is', () => {
        const counters: FencedDivTypeCounters = new Map();

        expect(createTitles('&', ['theorem'], counters).referenceText).toBe('1');
        expect(createTitles('(&)', ['lemma'], counters).referenceText).toBe('(2)');
    });

    it.each([
        ['théorème', 'Théorème'], ['école-é', 'École É'], ['1a', '1a'], ['x.y_z', 'X Y Z']
    ])('shows the class %s as %s', (className, title) => {
        expect(createTitles('', [className]).blockTitleText).toBe(title);
    });
});
