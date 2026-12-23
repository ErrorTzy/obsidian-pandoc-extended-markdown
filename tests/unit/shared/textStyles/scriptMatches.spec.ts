import type { TextStyle } from '../../../../src/shared/textStyles/textStyles';

import { ListPatterns } from '../../../../src/shared/patterns';
import { findStyledSpans } from '../../../../src/shared/textStyles/inlineSpans';
import { findScriptMatches } from '../../../../src/shared/textStyles/scriptMatches';
import { TEXT_STYLES } from '../../../../src/shared/textStyles/textStyles';

function findSuperscripts(text: string, styles: readonly TextStyle[] = TEXT_STYLES): string[] {
    return findScriptMatches(text, ListPatterns.SUPERSCRIPT_INLINE, findStyledSpans(text, styles))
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
        ['x^[a [b]{.ul}]{.smallcaps}^', []],
        ['x^[a[b]{.ul}]{.smallcaps}^', ['^[a[b]{.ul}]{.smallcaps}^']],
        ['[x^2^]{.underline}', ['^2^']],
        // Neither a part of styled text, nor text with spaces, is a superscript.
        ['[x^2]{.underline} y^3^', ['^3^']],
        ['x^[a b]{.underline}^', []],
        ['x^[a]{.other}^', []]
    ])('finds the superscripts of %s', (text, expected) => {
        expect(findSuperscripts(text)).toEqual(expected);
    });

    it('does not cross brackets whose style is disabled', () => {
        const text = 'x^[a]{.underline}^ y^[b]{.smallcaps}^ z^[c]{.ul .smallcaps}^';

        expect(findSuperscripts(text, [])).toEqual([]);
        expect(findSuperscripts(text, ['smallcaps']))
            .toEqual(['^[b]{.smallcaps}^', '^[c]{.ul .smallcaps}^']);
    });
});
