import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { FakePreview } from './tables/fakePreview';

const DEFINITIONS = [
    '::: {.theorem #thm title="T"}\nx\n:::', '(@a) x', '(@b-c) y', '{::P(#p)} z'
];

/** Show a paragraph which Obsidian has rendered of a source. */
async function show(html: string, source: string): Promise<string> {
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
    const text = preview.container.querySelector('p')?.textContent ?? '';
    preview.unload();
    return text;
}

describe('inline syntax in Reading mode', () => {
    afterEach(() => {
        document.body.replaceChildren();
        pluginStateManager.clearAllStates();
    });

    it.each([
        ['see @thm, [@thm], and @{thm}. x@thm', 'see T, T, and T. x@thm'],
        ['[see @thm] @thm [p. 3] @thm.x @thm:', '[see @thm] @thm [p. 3] @thm.x T:']
    ])('reads the citations in %s like Pandoc', async (text, expected) => {
        expect(await show(text, text)).toBe(expected);
    });

    it('finds the text of a citation in other elements', async () => {
        const source = '[see *x* @thm] @thm [*p*] @thm[^1]';
        expect(await show('[see <em>x</em> @thm] @thm [<em>p</em>] @thm' +
            '<sup class="footnote-ref"><a>[1]</a></sup>', source))
            .toBe('[see x @thm] @thm [p] T[1]');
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
