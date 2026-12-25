import { EditorSelection } from '@codemirror/state';
import { showLivePreview } from '../../helpers/livePreview';

const DEFINITIONS = '\n\n::: {.theorem #thm title="T"}\nx\n:::\n\n(@a) x\n\n{::P(#p)} z';

/** Show the first line of a note with things which it can refer to. The cursor can be at a `|`. */
const show = (source: string): string => {
    const cursor = source.indexOf('|');
    return showLivePreview(source.replace('|', '') + DEFINITIONS, cursor < 0 ? {} : { cursor })[0].text;
};

describe('inline syntax in Live Preview', () => {
    it.each([
        ['a| x^2^ b', 'a x«2» b'],
        ['a |x^2^ b', 'a x«2» b'],
        ['a x|^2^ b', 'a x^2^ b'],
        ['a x^2|^ b', 'a x^2^ b'],
        ['a x^2^| b', 'a x^2^ b'],
        ['a x^2^ |b', 'a x«2» b'],
        ['H~|2~ -- x^2^', 'H~2~ «–» x«2»'],
        ['a -|- b --- c', 'a -- b «—» c'],
        ['see (@|a) and @a', 'see (@a) and «1»'],
        ['see {::P(#|p)} and {::P(#p)}', 'see {::P(#p)} and «(P1)»'],
        ['see @t|hm and @thm', 'see @thm and «T»'],
        ['[see @thm, *p*.| 3] and @thm', '[see @thm, *p*. 3] and «T»']
    ])('shows its source at the cursor: %s', (source, shown) => {
        expect(show(source)).toBe(shown);
    });

    it('shows its source in a selection, but not next to it', () => {
        const text = 'x^2^ y^3^';
        const showSelection = (anchor: number, head: number): string =>
            showLivePreview(text, { cursor: [EditorSelection.range(anchor, head)] })[0].text;

        expect(showSelection(0, 9)).toBe(text);
        expect(showSelection(4, 5)).toBe('x«2» y«3»');
        expect(showSelection(7, 3)).toBe(text);
    });

    it.each([
        ['x^a b^ x^a\\ b^ ~a b~ ~~a~~', 'x^a b^ x«a b» ~a b~ ~~a~~'],
        ['\\^2^ x\\^2^ \\~2~ \\-- a', '\\^2^ x\\^2^ \\~2~ \\-- a'],
        ['a[^1] x^2^[^3] ^[note] y^2^', 'a[^1] x«2»[^3] ^[note] y«2»'],
        ['x^2^3^4^', 'x«2»3«4»'],
        ['\\{::P(#p)} {::Q}', '\\{::P(#p)} {::Q}'],
        ['[a -- b](c--d) -- e', '[a «–» b](c--d) «–» e'],
        ['\\[a](b--c) [a](b--c', '\\[a](b«–»c) [a](b«–»c'],
        ['[a] (b--c) d](e--f)', '[a] (b«–»c) d](e«–»f)']
    ])('reads %s like Pandoc', (source, shown) => {
        expect(show(source)).toBe(shown);
    });

    it.each([
        ['inline code', '`x^2^ -- (@a)`'],
        ['math', '$x^2^ -- y$'],
        ['a tag', '<b title="x^2^ -- (@a)">'],
        ['raw TeX', '\\textbf{x -- y}'],
        ['a wikilink', '[[x -- y]]'],
        ['an HTML comment', '<!-- x^2^ -->'],
        ['the target of a link', '[a](x~1~y--z "b--c")'],
        ['the target of an image', '![a](b--c.png)'],
        ['the target of a link with brackets and code in its text', '[[a] `]`](b--c)'],
        ['an address', '<https://x--y.z>'],
        ['an email address', '<a--b@c.de>'],
        ['a rule', '---'],
        ['a citation of another file', '@unknown']
    ])('is not in %s', (_name, source) => {
        expect(show(source)).toBe(source);
    });

    it('is not in code or math which goes on in the next line', () => {
        const text = ['a `b', '-- c` -- d $x', '-- y$ -- z'];
        expect(showLivePreview(text.join('\n')).map(line => line.text))
            .toEqual(['a `b', '-- c` «–» d $x', '-- y$ «–» z']);
    });

    it('is not in properties, tables, and code', () => {
        const text = [
            '---', 'title: a -- b', '---', '', 'a -- b | c', '--- | ---', 'd -- e | f', '',
            '    a -- b', '', '```', 'a -- b', '```', '', '~~~', 'a -- b'
        ];
        expect(showLivePreview(text.join('\n')).map(line => line.text)).toEqual(text);
    });

    it('is not below a code fence which is not closed, as Obsidian shows it as code', () => {
        const text = ['#. a -- b', '', '```', '#. c -- d', '', 'e^2^'];
        expect(showLivePreview(text.join('\n')).map(line => line.text))
            .toEqual(['«1. »a «–» b', ...text.slice(1)]);
    });

    it('replaces the parts of a citation around its formatting', () => {
        expect(show('[see `x -- y` @thm, *p*. 3; @thm]')).toBe('«»see `x -- y` «T», *p*. 3; «T»');
        expect(show('[see `x` @thm; *p*]')).toBe('[see `x` «T»; *p*]');
    });
});
