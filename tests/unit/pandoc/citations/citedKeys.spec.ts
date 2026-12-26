import { describe, expect, it } from '@jest/globals';

import { readCitedKeys } from '../../../../src/pandoc/core/citations/citedKeys';

const sources = (text: string, nocite?: unknown) => readCitedKeys(text, nocite).sources;

describe('cited keys', () => {
    it.each<[string, string, string[]]>([
        ['citations in the text and in brackets', 'See @a and [see @b, p. 3; -@c].', ['a', 'b', 'c']],
        ['each source once, in their order', '[@b] [@a] @b', ['b', 'a']],
        ['keys with punctuation', '[@doe:2020/a.b] @{https://x.org/a?b=1}', ['doe:2020/a.b', 'https://x.org/a?b=1']],
        ['locators with citations', '@a [p. 3; see @b]', ['a', 'b']],
        ['footnotes', 'x[^1] y^[@b]\n\n[^1]: See @a.', ['b', 'a']],
        ['headings, quotes, lists, and definitions', '# @a\n\n> - @b\n\nTerm\n:   @c', ['a', 'b', 'c']],
        ['cells of tables', '| x | y |\n|---|---|\n| @a | [@b] |', ['a', 'b']],
        ['cells with blocks', '+-----+\n| - @a|\n+-----+', ['a']],
        ['Windows line ends', '---\r\ntitle: "@x"\r\n---\r\n\r\n@a\r\n', ['a']]
    ])('are found in %s', (_name, text, expected) => {
        expect(new Set(sources(text))).toEqual(new Set(expected));
    });

    it.each<[string, string]>([
        ['code', '`@a`\n\n```\n@b\n```\n\n    @c'],
        ['math', '$@a$ $$[@b]$$'],
        ['addresses', 'mail@example.org and <me@example.org>'],
        ['links to notes', '[[@smith2020]] and [[@smith2020|Smith]] and ![[@b.png]]'],
        ['links and escapes', '[x](http://x.org/@a) \\@b'],
        ['HTML comments', '<!-- @a -->'],
        ['the properties', '---\nauthor: "@a"\n---\n\nText']
    ])('are not in %s', (_name, text) => {
        expect(sources(text)).toEqual([]);
    });

    it('are no references to fenced divs and examples', () => {
        const text = '::: Theorem #thm\nx\n:::\n\n(@good) An example.\n\nBy @thm, [see @thm, p. 1], (@good) and @good.';
        expect(readCitedKeys(text)).toEqual({ sources: [], mixedLabels: [] });
    });

    it('tells which labels Pandoc will take for sources', () => {
        expect(readCitedKeys('::: {#thm .theorem}\nx\n:::\n\n[@thm; @smith]'))
            .toEqual({ sources: ['smith'], mixedLabels: ['thm'] });
    });

    it('include those of the property nocite', () => {
        expect(sources('@a', '@b, @c')).toEqual(['a', 'b', 'c']);
        expect(sources('Text', ['@b', '@*'])).toEqual(['b', '*']);
    });
});
