import type { TextStyle } from '../../../../src/shared/textStyles/textStyles';

import { findStyledSpans } from '../../../../src/shared/textStyles/inlineSpans';
import { findScriptMatches } from '../../../../src/shared/textStyles/scriptMatches';
import { TEXT_STYLES } from '../../../../src/shared/textStyles/textStyles';

function findSuperscripts(text: string, styles: readonly TextStyle[] = TEXT_STYLES): string[] {
    return findScriptMatches('sup', text, findStyledSpans(text, styles), true)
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

    it.each([
        ['H~2~O and x~i~', ['~2~', '~i~']],
        ['~~struck~~ H~2~O', ['~2~']],
        ['~~~a~ H~2~O', ['~2~']],
        ['a~b~~ c~d~', ['~d~']],
        ['~a~b~c~', ['~a~', '~c~']],
        ['x\\~~a~ y~2~', ['~2~']],
        ['x~a\\~~ y', ['~a\\~~']]
    ])('finds the subscripts of %s, but no strikethrough', (text, expected) => {
        const matches = findScriptMatches('sub', text, [], true);

        expect(matches.map(({ from, to }) => text.slice(from, to))).toEqual(expected);
    });

    it('finds a superscript directly after a subscript', () => {
        expect(findSuperscripts('x~1~^2^')).toEqual(['^2^']);
        expect(findSuperscripts('x~^2^')).toEqual(['^2^']);
    });

    it('allows only escaped spaces around styled text in a script', () => {
        expect(findSuperscripts('x^[a\\ b]{.underline}^')).toEqual(['^[a\\ b]{.underline}^']);
    });
});
