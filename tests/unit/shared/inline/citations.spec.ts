import {
    findCitations,
    findExampleReferences,
    replaceCitations,
    replaceExampleReferences
} from '../../../../src/shared/inline/citations';

const LABELS: Record<string, string> = { thm: 'T', 'a.b': 'AB', 'a:b': 'ACB' };
const show = (source: string): string => replaceCitations(source, key => LABELS[key]);
const isKnown = (key: string): boolean => key in LABELS;
/** Text without any elements. */
const RENDERED = { getParent: () => null, isAfterEmphasis: () => false };

/** All of this is what Pandoc shows with the Lua filter for fenced divs. */
describe('citations', () => {
    it.each([
        ['@thm. @thm, @thm: @thm; @thm! @thm?', 'T. T, T: T; T! T?'],
        ['@thm- @thm-- x @thm--y @thm_ @thm*', 'T- T-- x T--y @thm_ T*'],
        ['@thm\'s @thm/x @thm/ @thm# @thm&', 'T\'s @thm/x T/ T# T&'],
        ['"@thm" *@thm* **@thm** (@thm) @thm)', '"T" *T* **T** (T) T)'],
        ['@a.b @a.b. @a:b @a:b: @a.c @a', 'AB AB. ACB ACB: @a.c @a'],
        ['@{thm} @{thm}x -@{thm} @{a.b} @{thm.} @{thm x}', 'T Tx T AB @{thm.} @{thm x}'],
        ['-@thm x-@thm "-@thm" (-@thm) --@thm', 'T x-T "T" (T) --T'],
        ['@@thm @ thm @thm@thm', '@T @ thm TT']
    ])('reads the keys in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each(['a@thm', '1@thm', '.@thm', '..@thm', 'é@thm', '中@thm', 'x@thm.com', '\\@thm'])(
        'takes %s for text', source => {
            expect(findCitations(source, isKnown)).toEqual([]);
        });

    it.each([
        ['中@thm文 (a)@thm )@thm ...@thm &@thm', '中@thm文 (a)T )T ...T &T'],
        ['\\\\@thm', '\\\\T']
    ])('reads those after other characters in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['[@thm] [ @thm ] [-@thm] [@{thm}] [@thm\n]', 'T T T T T'],
        ['[@thm]x x[@thm] [@thm] [p]', 'Tx xT T [p]'],
        ['[a@thm] see [@thm', '[a@thm] see [T'],
        ['[a; b @thm] [@thm; b]', '[a; b T] [T; b]'],
        ['[a [@thm] b]', '[a T b]']
    ])('replaces brackets with nothing but a key in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['[see @thm] [@thm p. 3] [@thm, p. 3] [see *x* @thm] [-@thm, a]', 'see T T p. 3 T, p. 3 see *x* T T, a'],
        ['[(@thm)] [a [b] @thm] [a @thm [b] c] [见，@thm，三]', '(T) a [b] T a T [b] c 见，T，三'],
        ['[a `]` @thm] [a \\] @thm] [a\n@thm] [see @thm]: y', 'a `]` T a \\] T a\nT see T: y'],
        ['[@thm; @a.b] [@thm;@a.b ] [@thm ; @a.b] [@thm;\n@a.b] [a @thm, b; c @a.b d]', 'T; AB T; AB T; AB T;\nAB a T, b; c AB d'],
        ['[@thm "a; b"; @a.b &amp; c] [@thm *a; b*; @a.b]', 'T "a; b"; AB &amp; c T *a; b*; AB']
    ])('shows the text around the keys in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['@thm [p. 3] @thm[p] @thm\n[ p ] -@thm [p]', 'T, p. 3 T, p T, p T, p'],
        ['@thm [, p. 3] @thm [: a] @thm [（三）] @thm [*a*]', 'T, p. 3 T: a T（三） T, *a*'],
        ['@thm [@a.b] @thm [see @a.b, p] @thm [p; @a.b] @thm [;@a.b]', 'T; AB T; see AB, p T, p; AB T; AB'],
        ['@thm [p;] @thm [@a.b; p] @thm [p *]', 'T [p;] T [AB; p] T [p *]']
    ])('shows the text after the keys in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['[@thm and @a.b] [@thm and @x] [a @thm. @thm]', 'T and AB T and @x a T. T'],
        ['[see [@a.b] @thm] [@thm, see @a.b [p]] [a *@a.b* @thm]', 'see AB T T, see AB, p a *AB* T'],
        ['[a [b [c @thm] @thm] @thm]', 'a b c T T T']
    ])('shows the citations in the text of others in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        '[@thm; @x]', '[@x; @thm]', '[see @x and @thm]', '@thm [@x]', '@thm [p; @x]', '@x [see @thm]', '[@x [@thm]]'
    ])('keeps the citation %s, which has another key', source => {
        expect(show(source)).toBe(source);
    });

    it.each([
        ['[**@thm**] [*see @thm*] ["@thm"] [a **b @thm**]', '[**T**] [*see T*] ["T"] [a **b T**]'],
        ['[@thm *] [@thm *a] [_a @thm] [@thm; *a @a.b]', '[T *] [T *a] [_a T] [T; *a AB]'],
        ['[@thm * a] [@thm a_b] [@thm `*`] [@{a]b}]', 'T * a T a_b T `*` [@{a]b}]']
    ])('takes brackets around emphasis with a key or unclosed emphasis for text in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['*x*@thm **定理**@thm _x_@{thm} [*x*@thm]', '*x*@thm **定理**@thm _x_@{thm} [*x*@thm]'],
        ['*x* @thm *x*[@thm] *x*-@thm ~~x~~@thm `x`@thm', '*x* T *x*T *x*-T ~~x~~T `x`T'],
        ['*@thm* x*@thm* **a *@thm***', '*T* x*T* **a *T***']
    ])('takes keys directly after emphasis for text in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['@thm [p', 'T [p'],
        ['@thm [] @thm [ ] x', 'T T x'],
        ['@thm *x* [p] @thm: [p]', 'T *x* [p] T: [p]'],
        ['@thm [x](u) @thm [a]{.underline} @thm [^1]', 'T [x](u) T [a]{.underline} T [^1]'],
        ['[see @thm](u) [@thm](u) [see @thm][x]', '[see T](u) [T](u) [see T][x]'],
        ['@thm [@a.b](u) @thm [@a.b] (u) [^@thm] [^a @thm]', 'T [AB](u) T; AB (u) [^@thm] ^a T'],
        ['[@thm]{.underline} x^[see @thm]', '[T]{.underline} x^[see T]'],
        ['[^a^@thm] [^a[@thm] [^a[@thm]]', '^a^T [^aT [^aT]']
    ])('reads other brackets as text in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each(['`@thm`', '$@thm$', '[[@thm]]', '[[x|@thm]]', '[x](@thm)', '<a href="@thm">'])(
        'does not look into %s', source => {
            expect(show(source)).toBe(source);
        });

    it('reads rendered text as it is', () => {
        expect(findCitations('`@thm` $ @x $ [see @thm; @a.b]', isKnown, RENDERED)).toEqual([
            { start: 1, end: 5, parts: [{ start: 1, end: 5, key: 'thm', text: '', keys: ['thm'] }] },
            { start: 14, end: 30, parts: [
                { start: 14, end: 15, text: '', keys: ['thm', 'a.b'] },
                { start: 19, end: 23, key: 'thm', text: '', keys: ['thm', 'a.b'] },
                { start: 25, end: 30, key: 'a.b', text: '', keys: ['thm', 'a.b'] }
            ] }
        ]);
    });

    it('tells which keys a citation in another one needs', () => {
        const [citation, ...others] = findCitations('[@thm and @a.b]', isKnown);

        expect(others).toEqual([]);
        expect(citation.parts.map(({ start, end, keys }) => [start, end, keys])).toEqual([
            [0, 5, ['thm']], [10, 14, ['thm', 'a.b']], [14, 15, ['thm']]
        ]);
    });

    it.each([
        ['brackets', '['.repeat(100_000) + '@a'],
        ['nested brackets', '['.repeat(50_000) + '@a' + ']'.repeat(50_000)],
        ['citations with an open bracket', '@a ['.repeat(50_000)],
        ['citations', '@a.b '.repeat(50_000)],
        ['parts', `[${'@a;'.repeat(50_000)}]`],
        ['long keys', `@${'a.'.repeat(100_000)}`],
        ['nested citations', '[x '.repeat(50_000) + '@a]'.repeat(50_000)],
        ['citations in the text of one', `[@a ${'[@a; @a] @a [x] '.repeat(20_000)}]`],
        ['unclosed emphasis', '[*x @a] _y "z '.repeat(20_000)],
        ['emphasis', '[*x* **y** @a] '.repeat(20_000)]
    ])('reads thousands of %s in linear time', (_name, text) => {
        const start = performance.now();
        findCitations(text, () => true);
        findCitations(text, () => false);
        expect(performance.now() - start).toBeLessThan(2000);
    });
});

const NUMBERS: Record<string, number> = { x: 1, 'y-z': 2, 'ä': 3, 文: 4 };

/** All of this is what Pandoc shows if the examples are before the text. */
describe('references to examples', () => {
    it.each([
        ['@x (@x) (see @x) (@x, @y-z) @ä @文', '1 (1) (see 1) (1, 2) 3 4'],
        ['中@x a@x.com .@x @x\'s (@x*) ((@x))', '中1 a1.com .1 1\'s (1*) ((1))'],
        ['(@x)(@x) @x@x (@x @x) -@x -(@x)', '(1)(1) 11 (1 1) -1 -(1)'],
        ['@x [p] [a; (@x)] \\(@x) *(@x)* **@x**', '1 [p] [a; (1)] \\(1) *(1)* **1**'],
        ['[(@x)](u) [(@x)]{.a} [see @x](u) [(@x)][r]', '[(1)](u) [(1)]{.a} [see 1](u) [(1)][r]']
    ])('reads the labels in %s', (source, expected) => {
        expect(replaceExampleReferences(source, label => NUMBERS[label])).toBe(expected);
    });

    it.each([
        '[@x]', '[see @x]', '[(@x)]', '[a (@x) b]', '@{x}', '@x.y', '@x:y', '@x文', '@x_', '@x-1', '(@xy)',
        '\\@x', '(\\@x)', '`(@x)`', '$(@x)$', '[[(@x)]]', '[[a|(@x)]]', '[a](@x)', '@ x', '(@)'
    ])('takes %s for text or a citation', source => {
        expect(replaceExampleReferences(source, label => NUMBERS[label])).toBe(source);
    });

    it('reads rendered text as it is', () => {
        expect(findExampleReferences('`(@x) @x', undefined, RENDERED)).toEqual([
            { start: 1, end: 5, label: 'x', hasParentheses: true },
            { start: 6, end: 8, label: 'x', hasParentheses: false }
        ]);
    });

    it('reads those in the text of citations which are shown', () => {
        const source = '[@thm, (@x)] [see (@x), @thm] @thm [(@x)] [@thm; [@thm] @x]';

        expect(replaceExampleReferences(source, label => NUMBERS[label], isKnown))
            .toBe('[@thm, (1)] [see (@x), @thm] @thm [(@x)] [@thm; [@thm] @x]');
    });
});
