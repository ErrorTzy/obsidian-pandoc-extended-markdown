import { getFencedDivCssClasses } from '../../../../src/shared/rendering/fencedDivElement';

describe('getFencedDivCssClasses', () => {
    it('returns every class once which does not only control the number', () => {
        expect(getFencedDivCssClasses(['Class1', 'class2', '&', 'accent', 'no-num', 'class2']))
            .toEqual(['class1', 'class2', 'accent']);
    });
});
