import {
    findCitations,
    findExampleReferences,
    replaceCitations,
    replaceExampleReferences
} from '../../../src/shared/utils/citations';

const LABELS: Record<string, string> = { thm: 'T', 'a.b': 'AB', 'a:b': 'ACB' };
const show = (source: string): string => replaceCitations(source, key => LABELS[key]);

/** A known key refers to its fenced div wherever it is, which goes beyond the citations of Pandoc. */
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

    it.each([
        ['a@thm 1@thm .@thm ..@thm é@thm 见@thm。', 'aT 1T .T ..T éT 见T。'],
        ['x@thm.com 见@thm文 \\@thm x\\@thm', 'x@thm.com 见@thm文 \\@thm x\\@thm']
    ])('reads keys after words in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['(a)@thm )@thm ...@thm &@thm', '(a)T )T ...T &T'],
        ['\\\\@thm', '\\\\T']
    ])('reads those after other characters in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['[@thm] [ @thm ] [-@thm] [@{thm}] [@thm\n]', 'T T T T T'],
        ['[@thm]x x[@thm] [@thm] [p]', 'Tx xT T [p]'],
        ['[a@thm] see [@thm', '[aT] see [T'],
        ['[a; b @thm] [@thm; b]', '[a; b T] [T; b]'],
        ['[a [@thm] b]', '[a T b]']
    ])('replaces brackets with nothing but a key in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['[@thm; @a.b] [see @thm] [@thm p. 3] [@thm, p. 3]', '[T; AB] [see T] [T p. 3] [T, p. 3]'],
        ['[see *x* @thm] [(@thm)] [a [b] @thm] [a [@thm] @a.b]', '[see *x* T] [(T)] [a [b] T] [a [T] AB]'],
        ['[a `]@thm` @thm] [a \\] @thm] [a\n@thm]', '[a `]@thm` T] [a \\] T] [a\nT]'],
        ['[a @thm. @thm x@thm \\@thm]', '[a T. T xT \\@thm]'],
        ['@thm [p. 3] @thm[p] @thm\n[p] @thm [@a.b] @thm [see @a.b]', 'T [p. 3] T[p] T\n[p] T [AB] T [see AB]']
    ])('keeps the other text of the citations in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each([
        ['@thm [p', 'T [p'],
        ['@thm [] @thm [ ] x', 'T T x'],
        ['@thm *x* [p] @thm: [p]', 'T *x* [p] T: [p]'],
        ['@thm [x](u) @thm [a]{.underline} @thm [^1]', 'T [x](u) T [a]{.underline} T [^1]'],
        ['[see @thm](u) [@thm](u) [see @thm][x]', '[see T](u) [T](u) [see T][x]'],
        ['[@thm]{.underline} x^[see @thm]', '[T]{.underline} x^[see T]']
    ])('reads other brackets as text in %s', (source, expected) => {
        expect(show(source)).toBe(expected);
    });

    it.each(['`@thm`', '$@thm$', '[[@thm]]', '[[x|@thm]]', '[x](@thm)', '<a href="@thm">'])(
        'does not look into %s', source => {
            expect(show(source)).toBe(source);
        });

    it('reads rendered text as it is', () => {
        expect(findCitations('`@thm` $ @thm $ [see @thm]', false)).toEqual([
            { start: 1, end: 5, key: 'thm' }, { start: 9, end: 13, key: 'thm' }, { start: 21, end: 25, key: 'thm' }
        ]);
    });

    it.each([
        ['brackets', '['.repeat(100_000) + '@a'],
        ['nested brackets', '['.repeat(50_000) + '@a' + ']'.repeat(50_000)],
        ['citations with an open bracket', '@a ['.repeat(50_000)],
        ['citations', '@a.b '.repeat(50_000)],
        ['parts', `[${'@a;'.repeat(50_000)}]`],
        ['long keys', `@${'a.'.repeat(100_000)}`]
    ])('reads thousands of %s in linear time', (_name, text) => {
        const start = performance.now();
        findCitations(text);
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
        expect(findExampleReferences('`(@x) @x', false)).toEqual([
            { start: 1, end: 5, label: 'x', hasParentheses: true },
            { start: 6, end: 8, label: 'x', hasParentheses: false }
        ]);
    });
});
