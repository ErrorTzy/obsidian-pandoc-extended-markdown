import { showLivePreview } from '../../helpers/livePreview';

const show = (text: string): string[] => showLivePreview(text).map(line => line.text);

/** Get the numbers of the lines which have a class. */
const findLines = (lines: ReturnType<typeof showLivePreview>, className: string): number[] =>
    lines.flatMap(({ classes }, index) => classes.includes(className) ? index + 1 : []);

describe('lists in Live Preview', () => {
    it('renders the markers of all kinds of lists, except for those which Obsidian renders', () => {
        expect(show('#. one\n#. two')).toEqual(['«1. »one', '«2. »two']);
        expect(show('A.  one\nB.  two\n\ni) one\nii) two')).toEqual(['«A. »one', '«B. »two', '', '«i) »one', '«ii) »two']);
        expect(show('(@a) one\n(@) two')).toEqual(['«(1) »one', '«(2) »two']);
        expect(show('{::P} one\n{::Q(#a)} two')).toEqual(['«(P) »one', '«(Q1) »two']);
        expect(show('Term\n:   one\n~   two')).toEqual(['Term', '«• »one', '«• »two']);
        expect(show('- one\n1. two')).toEqual(['- one', '1. two']);
    });

    it('leaves text alone which is no list item', () => {
        const text = [': one', '', '#.one', '', 'A.one', '', 'A. one', '', '(@a)one', '', '{::P}one', '', '(@ a) {@::b}'];
        expect(show(text.join('\n'))).toEqual(text);
    });

    it('marks unordered items after definitions, and in them', () => {
        const lines = showLivePreview('Term\n: one\n\n    - a\n\nText\n\n- a\n    - b\n\n        code');
        expect(findLines(lines, 'pem-unordered-list-marker-dash')).toEqual([4, 8, 9]);
        expect(findLines(lines, 'cm-pem-definition-paragraph')).toEqual([2, 4]);
    });

    it('renders unordered items in lists which only the plugin knows', () => {
        expect(show('A.  one\n    * two\n        + three\nB.  four'))
            .toEqual(['«A. »one', '    «* »two', '        «+ »three', '«B. »four']);
    });
});

describe('inline syntax in Live Preview', () => {
    const DEFINITIONS = '\n\n::: {.theorem #thm title="T"}\nx\n:::\n\n(@a) x\n\n(@b-c) y\n\n{::P(#p)} z';
    /** Show the first paragraph of a note with things which it can refer to. */
    const showParagraph = (text: string): string =>
        show(text + DEFINITIONS).slice(0, text.split('\n').length).join('\n');

    it.each([
        ['see @thm, [@thm], and @{thm}.', 'see «T», «T», and «T».'],
        ['a@thm [see @x] @thm [@x] \\@thm @thm.x', 'a@thm [see @x] @thm [@x] \\@thm @thm.x'],
        ['[see @thm, *p*. 3] [@thm;@thm]', '«»see «T», *p*. 3«» «T»«; »«T»'],
        ['@thm [p. 3; @thm] [@thm, (@a)] **x**@thm', '«T»«, »p. 3; «T» «T», «(1)»«» **x**@thm'],
        ['[see @thm](u) # @thm: -@thm', '[see «T»](u) # «T»: «T»']
    ])('reads the citations in %s like Pandoc', (text, expected) => {
        expect(showParagraph(text)).toBe(expected);
    });

    it.each([
        ['see @a, (@a), (see @b-c), 中@a, a@a.com', 'see «1», «(1)», (see «2»), 中«1», a«1».com'],
        ['[(@a)] [see @a] [a; (@a)] @a.b \\@a (@zz)', '[(@a)] [see @a] [a; «(1)»] @a.b \\@a (@zz)']
    ])('reads the references to examples in %s like Pandoc', (text, expected) => {
        expect(showParagraph(text)).toBe(expected);
    });

    it.each([
        ['P~a~^b^', 'P«a»«b»'],
        ['P^b^~a~', 'P«b»«a»'],
        ['P~a~^b^~c~ ^d^', 'P«a»«b»«c» «d»'],
        ['a -- b --- c', 'a «–» b «—» c']
    ])('renders %s', (text, expected) => {
        expect(showParagraph(text)).toBe(expected);
    });

    it.each(['#. ', 'A.  ', '(@x) ', '{::X} ', ': ', '- ', '1. ', '# ', '> '])('renders the text after %j', marker => {
        const [line] = showParagraph(`${marker}H~2~ (@a) @thm {::P(#p)} -- x`).split('\n');
        expect(line).toMatch(/H«2» «\([12]\)» «T» «\(P1\)» «–» x$/);
    });

    it('renders the terms of definition lists like their definitions', () => {
        expect(showParagraph('H~2~ (@a) @thm {::P(#p)} -- x\n:   H~2~ (@a) @thm {::P(#p)} -- x'))
            .toBe('H«2» «(1)» «T» «(P1)» «–» x\n«• »H«2» «(1)» «T» «(P1)» «–» x');
    });

    it('keeps the text of wikilinks, which is no Markdown', () => {
        expect(showParagraph('[[A -- B]] ![[2^3^]] [[A|(@a) -- H~2~]] [a -- b](u) x -- y'))
            .toBe('[[A -- B]] ![[2^3^]] [[A|(@a) -- H~2~]] [a «–» b](u) x «–» y');
    });

    it('shows the source of code', () => {
        expect(showParagraph('`(@a) ^2^` {::P(#p)}=`{::P(#p)}` x^2^')).toBe('`(@a) ^2^` «(P1)»=`{::P(#p)}` x«2»');
        const code = '```\n(@a) x^2^\n\n{::P} H~2~O\n#. a\n```';
        expect(showParagraph(`${code}\nx^2^`)).toBe(`${code}\nx«2»`);
    });
});

describe('fenced divs in Live Preview', () => {
    const FRAME = 'cm-pem-fenced-div-line';

    it('shows titles with numbers, which divs in quotes also have', () => {
        expect(show([
            '> ::: {.theorem #a title="Theorem &"}', '> a', '> :::', '',
            '::: {.theorem #b title="Theorem &"}', 'b', ':::', '',
            '::: {.theorem #b title="Theorem &"}', 'c', ':::', '',
            'see @a and @b.'
        ].join('\n')).slice(4)).toEqual([
            '«Theorem 2»', 'b', '«»', '', '«Theorem 3»', 'c', '«»', '', 'see «Theorem 1» and «Theorem 2».'
        ]);
    });

    it.each([
        ['another div', '::: a\ntext\n:::'],
        ['an ATX heading', '# Heading'],
        ['a setext heading', 'Heading\n======='],
        ['a code block', '```\ncode\n```'],
        ['a closing HTML tag', '<div>\ntext\n</div>'],
        ['a link definition', '[link]: https://example.com']
    ])('can start right after %s', (_name, before) => {
        expect(show(`${before}\n::: note\ntext\n:::`).slice(-3)).toEqual(['«Note»', 'text', '«»']);
    });

    it.each([
        ['after text', 'text\n::: note\ntext\n:::'],
        ['after inline HTML', '<span>x</span>\n::: note\ntext\n:::'],
        ['in an HTML comment', '<!--\n\n::: note\ntext\n:::\n\n-->'],
        ['in code', '```\n::: note\ntext\n:::\n```'],
        ['with indentation', ' ::: note\ntext\n:::']
    ])('cannot start %s', (_name, text) => {
        expect(findLines(showLivePreview(text), FRAME)).toEqual([]);
    });

    it('does not end in code', () => {
        const lines = showLivePreview('::: note\n```\n:::\n```\nmore\n:::');
        expect(findLines(lines, FRAME)).toEqual([1, 5, 6]);
        expect(lines[5].text).toBe('«»');
    });

    it('has nested divs, which need a blank line after text', () => {
        expect(show('::: a\n::: b\ntext\n:::\n:::')).toEqual(['«A»', '«B»', 'text', '«»', '«»']);
        expect(show('::: a\ntext\n\n::: b\ntext\n:::\n:::')).toEqual(['«A»', 'text', '', '«B»', 'text', '«»', '«»']);
        expect(show('::: a\ntext\n::: b\ntext\n:::\n:::')).toEqual(['«A»', 'text', '::: b', 'text', '«»', ':::']);
    });

    it('frames every line, whatever is on it', () => {
        const text = [
            '::: note', '#. a', '', 'A.  b', '    c', '', '(@a) d', '', '{::P} e', '', '- f', '    - g', '',
            '1. h', '', 'Term', ': i', '', '    j', '', ':::'
        ];
        expect(findLines(showLivePreview(text.join('\n')), FRAME)).toEqual(text.map((_, index) => index + 1));
    });

    it('frames the lines of tables, which have no other syntax', () => {
        const text = '::: note\nA.  B\n--- ---\nA.  H~2~O\n:::\n\nA.  item';
        const lines = showLivePreview(text, { tableLines: new Set([2, 3, 4]) });

        expect(lines.map(line => line.text))
            .toEqual(['«Note»', 'A.  B', '--- ---', 'A.  H~2~O', '«»', '', '«A. »item']);
        expect(findLines(lines, FRAME)).toEqual([1, 2, 3, 4, 5]);
        expect(findLines(lines, 'HyperMD-list-line')).toEqual([7]);
        // Without the table, the same lines are list items.
        expect(findLines(showLivePreview(text), 'HyperMD-list-line')).toEqual([2, 4, 7]);
    });

    it.each([
        ['with attributes', '::: {.attr #x}', '::: {.attr #x}', '«Attr»'],
        ['without spaces', ':::{.attr #x}', ':::{.attr #x}', '«Attr»'],
        ['with only an id', '::: {#x}', '::: {#x}', '«»'],
        ['with trailing colons', '::: {.attr #x} ::::::', '::: {.attr #x} ::::::', '«Attr»'],
        ['with a readable title', '::: Theorem #x data=1', '', '«Theorem»'],
        ['with a title after attributes', '::: {.attr #x} some title', '', '«some title»'],
        ['with a title before attributes', '::: some title {.attr #x}', '', '«some title»']
    ])('can be written %s, which is Pandoc or readable syntax', (_name, opening, pandocOpening, title) => {
        const text = `${opening}\ntext\n:::\n\nsee @x.`;
        const [shown, , , , reference] = show(text);
        expect(shown).toBe(title);
        expect(reference).not.toContain('@x');

        const [strict] = showLivePreview(text, { settings: { enableReadableFencedDivSyntax: false } });
        expect(strict.text).toBe(pandocOpening ? title : opening);
    });

    it.each([
        '::: {.theorem, #id}', ':::example_2 {.attr}', ':::example_4 {#id}', ':::{.attr} example_6', '::: {example_7, .attr}'
    ])('leaves %s alone, which is text for Pandoc', opening => {
        const text = [opening, 'text', ':::', '', 'see @id.'];
        expect(show(text.join('\n'))).toEqual(text);
    });

    it('has no titles and references without the extras', () => {
        const lines = showLivePreview('::: {.theorem #thm}\ntext\n:::\n\nsee @thm.', {
            settings: { enableFencedDivExtras: false }
        });
        expect(lines.map(line => line.text)).toEqual(['«»', 'text', '«»', '', 'see @thm.']);
    });
});

describe('syntax which is turned off', () => {
    it('is not rendered in Live Preview', () => {
        const text = [
            'A.  one', '', '(@a) one', '', '{::P} one', '', '#. one', '', 'Term', ': one', '',
            '::: note', 'x^2^ -- H~2~O (@a) {::P}', ':::'
        ];
        const lines = showLivePreview(text.join('\n'), {
            settings: {
                enableFancyLists: false,
                enableExampleLists: false,
                enableCustomLabelLists: false,
                enableHashAutoNumber: false,
                enableDefinitionLists: false,
                enableFencedDivs: false,
                enableSuperscript: false,
                enableSubscript: false,
                enableSmartDashes: false
            }
        });
        expect(lines).toEqual(text.map(line => ({ text: line, classes: [] })));
    });
});
