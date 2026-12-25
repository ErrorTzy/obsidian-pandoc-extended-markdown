import type { OrderedListMarkerStyle } from '../../../src/shared/types/orderedListTypes';
import { formatMarker } from '../../../src/editor-extensions/listAutocompletion/utils/markerType';

describe('markers of ordered items', () => {
    const format = (style: OrderedListMarkerStyle, ordinal: number, isTask = false): string =>
        formatMarker({ kind: 'ordered', style, taskState: isTask ? 'unchecked' : null }, ordinal);

    it.each<[string, OrderedListMarkerStyle, number]>([
        ['A.', 'upper-alpha-period', 1],
        ['Z.', 'upper-alpha-period', 26],
        ['I.', 'upper-roman-period', 1],
        ['V.', 'upper-roman-period', 5],
        ['M.', 'upper-roman-period', 1000]
    ])('have two spaces after %s, which could be an initial', (marker, style, ordinal) => {
        expect(format(style, ordinal)).toBe(`${marker}  `);
    });

    it.each<[string, OrderedListMarkerStyle, number]>([
        ['II.', 'upper-roman-period', 2],
        ['a.', 'lower-alpha-period', 1],
        ['1.', 'decimal-period', 1],
        ['A)', 'upper-alpha-one-paren', 1],
        ['(I)', 'upper-roman-two-parens', 1]
    ])('have one space after %s', (marker, style, ordinal) => {
        expect(format(style, ordinal)).toBe(`${marker} `);
    });

    it('have these spaces before a checkbox too', () => {
        expect(format('upper-alpha-period', 1, true)).toBe('A.  [ ] ');
    });
});
