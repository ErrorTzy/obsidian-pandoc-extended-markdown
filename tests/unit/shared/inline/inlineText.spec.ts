import { getInlineText } from '../../../../src/shared/inline/inlineText';

describe('getInlineText', () => {
    it.each([
        ['_a_ and __b__', 'a and b'],
        ['_a_ _b_', 'a b'],
        ['(_a_)', '(a)'],
        ['_a_\u00A0é_b_', 'a\u00A0é_b_'],
        ['snake_case_name', 'snake_case_name'],
        ['a__b_ c', 'a_b c'],
        ['_a__b_', 'ab'],
        ['1_2_ _3_', '1_2_ 3']
    ])('takes the underscores off %s only around words', (source, expected) => {
        expect(getInlineText(source)).toBe(expected);
    });
});
