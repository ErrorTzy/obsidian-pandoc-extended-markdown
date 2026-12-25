import { formatOrderedListMarker } from '../../../../src/shared/lists/orderedListMarkers';

describe('formatOrderedListMarker', () => {
    it.each([
        ['decimal-period', 3, '3.'],
        ['lower-alpha-period', 2, 'b.'],
        ['lower-roman-period', 4, 'iv.'],
        ['upper-alpha-one-paren', 3, 'C)'],
        ['upper-roman-two-parens', 11, '(XI)']
    ] as const)('formats %s with %i', (style, ordinal, marker) => {
        expect(formatOrderedListMarker(style, ordinal)).toBe(marker);
    });

    it('repeats the last letter, as Pandoc has no markers with two', () => {
        expect(formatOrderedListMarker('lower-alpha-period', 26)).toBe('z.');
        expect(formatOrderedListMarker('upper-alpha-one-paren', 27)).toBe('Z)');
    });
});
