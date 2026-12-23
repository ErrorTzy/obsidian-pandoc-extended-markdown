import { findScriptMatches } from '../../../../src/live-preview/pipeline/utils/scriptMatches';
import { ListPatterns } from '../../../../src/shared/patterns';

function findSuperscripts(text: string, allowUnderline = true): string[] {
    return findScriptMatches(text, ListPatterns.SUPERSCRIPT_INLINE, allowUnderline)
        .map(({ from, to, rawText }) => {
            expect(text.slice(from, to)).toBe(rawText);
            return rawText;
        });
}

describe('findScriptMatches', () => {
    it.each([
        ['x^2^ and y^3^', ['^2^', '^3^']],
        ['x^[a]{.underline}^', ['^[a]{.underline}^']],
        ['x^a[b]{.ul}c^ y^2^', ['^a[b]{.ul}c^', '^2^']],
        ['[x^2^]{.underline}', ['^2^']],
        // Neither a part of underlined text, nor text with spaces, is a superscript.
        ['[x^2]{.underline} y^3^', ['^3^']],
        ['x^[a b]{.underline}^', []],
        ['x^[a]{.other}^', []]
    ])('finds the superscripts of %s', (text, expected) => {
        expect(findSuperscripts(text)).toEqual(expected);
    });

    it('does not cross brackets without underlines', () => {
        expect(findSuperscripts('x^[a]{.underline}^', false)).toEqual([]);
    });
});
