import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { FakePreview } from './tables/fakePreview';

const DEFINITIONS = [
    '::: {.theorem #thm title="T"}\nx\n:::', '(@a) x', '(@b-c) y', '{::P(#p)} z'
];

/** Show a paragraph which Obsidian has rendered of a source. */
async function render(html: string, source: string): Promise<Element | null> {
    const preview = new FakePreview(true);
    document.body.append(preview.container.parentElement as HTMLElement);
    let line = 0;
    preview.render([source, ...DEFINITIONS].join('\n\n'), [source, ...DEFINITIONS].map((block, index) => {
        const start = line;
        const end = start + block.split('\n').length - 1;
        line = end + 2;
        return [`<p>${index === 0 ? html : block.replace(/\n/g, '<br>\n')}</p>`, start, end];
    }));
    await new Promise(resolve => window.setTimeout(resolve, 20));
    const shown = preview.container.firstElementChild;
    preview.unload();
    return shown;
}

async function show(html: string, source: string): Promise<string> {
    return (await render(html, source))?.querySelector('p')?.textContent ?? '';
}

describe('inline syntax in Reading mode', () => {
    afterEach(() => {
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
    });

    it.each([
        ['see @thm, [@thm], and @{thm}. x@thm', 'see T, T, and T. x@thm'],
        ['[see @thm] @thm [p. 3] @thm.x @thm:', 'see T T, p. 3 @thm.x T:'],
        ['[@thm;@thm, a] [@thm; @x] [@thm, (@a)]', 'T; T, a [@thm; @x] T, (1)']
    ])('reads the citations in %s like Pandoc', async (text, expected) => {
        expect(await show(text, text)).toBe(expected);
    });

    it('finds the text of a citation in other elements', async () => {
        const source = '[see *x* @thm] @thm [*p*] @thm[^1]';
        expect(await show('[see <em>x</em> @thm] @thm [<em>p</em>] @thm' +
            '<sup class="footnote-ref"><a>[1]</a></sup>', source))
            .toBe('see x T T, p T[1]');
    });

    it.each([
        ['[**@thm**] *@thm* [p]', '[<strong>@thm</strong>] <em>@thm</em> [p]', '[T] T [p]'],
        ['**x**@thm *x* @thm ~~*x*~~@thm', '<strong>x</strong>@thm <em>x</em> @thm <del><em>x</em></del>@thm',
            'x@thm x T xT'],
        ['[x](u)@thm x*@thm*', '<a href="u">x</a>@thm x<em>@thm</em>', 'xT xT'],
        ['[@thm;\n@thm] @thm\n[p]', '[@thm;<br>\n@thm] @thm<br>\n[p]', 'T;\nT T, p']
    ])('reads the markup around the keys in %s', async (source, html, expected) => {
        expect(await show(html, source)).toBe(expected);
    });

    it.each([
        ['see @a, (@a), (see @b-c), 中@a, a@a.com, @a’s', 'see 1, (1), (see 2), 中1, a1.com, 1’s'],
        ['[(@a)] [see @a] [a; (@a)] @a.b @a-1 (@zz)', '[(@a)] [see @a] [a; (1)] @a.b @a-1 (@zz)']
    ])('reads the references to examples in %s like Pandoc', async (text, expected) => {
        expect(await show(text, text)).toBe(expected);
    });

    it.each([
        ['A.  see (@a) and @b-c', 'see (1) and 2'],
        ['(@d) see (@a) and @b-c', 'see (2) and 3'],
        ['#. see (@a) and @b-c', 'see (1) and 2']
    ])('shows references in the item %s', async (text, expected) => {
        const shown = await render(text, text);
        expect(shown?.querySelector('ol > li')?.textContent?.trim()).toBe(expected);
    });

    it.each([
        ['a \\-- b \\--- c -\\-- d \\\\-- e -- f', 'a -- b --- c --- d \\-- e -- f',
            'a -- b -– c --- d \\– e – f'],
        ['\\^a^ b^2^ \\~a~ c~2~ x\\^2^', '^a^ b^2^ ~a~ c~2~ x^2^', '^a^ b2 ~a~ c2 x^2^'],
        ['\\@a (\\@a) \\(@a) @a', '@a (@a) (@a) @a', '@a (@a) (1) 1'],
        ['\\@thm \\[@thm] [@thm]', '@thm [@thm] [@thm]', '@thm [T] T'],
        ['x \\{::P(#p)} {::P(#p)}', 'x {::P(#p)} {::P(#p)}', 'x {::P(#p)} (P1)'],
        ['`\\--` \\-- *b -- \\-- c*', '<code>\\--</code> -- <em>b -- -- c</em>', '\\-- -- b – -- c'],
        ['a \\-- b\na -- b', 'a -- b<br>\na -- b', 'a -- b\na – b'],
        ['漢字\\--漢字--𝒳', '漢字--漢字--𝒳', '漢字--漢字–𝒳']
    ])('takes no character after a backslash for syntax in %s', async (source, html, expected) => {
        expect((await show(html, source)).replace(/\u200b/g, '')).toBe(expected);
    });

    it.each([
        ['\\(1) x', '(1) x'], ['a\\. x', 'a. x'], ['\\#. x', '#. x'], ['\\(@) x', '(@) x'], ['\\{::P} x', '{::P} x']
    ])('shows no list for %s', async (source, html) => {
        const shown = await render(html, source);
        expect(shown?.querySelector('ol, .pem-custom-label-list')).toBeNull();
        expect(shown?.textContent?.trim()).toBe(html);
    });

    it('keeps the text of wikilinks, which is no Markdown', async () => {
        const link = (target: string, text: string, isWikilink = false): string =>
            `<a class="internal-link" data-href="${target}"${isWikilink ? ` aria-label="${target}"` : ''}>${text}</a>`;
        const source = '[[A -- B]] [[A#b -- c]] [[A|2^3^]] [a -- b](A) x -- y';
        expect(await show([
            link('A -- B', 'A -- B'), link('A#b -- c', 'A &gt; b -- c'), link('A', '2^3^', true), link('A', 'a -- b')
        ].join(' ') + ' x -- y', source)).toBe('A -- B A > b -- c 2^3^ a \u2013 b x \u2013 y');
    });
});
