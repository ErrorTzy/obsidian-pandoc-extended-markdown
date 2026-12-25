import {
    allowsFencedDivOpeningAfterLine,
    isFencedDivClosing,
    parseFencedDivOpening
} from '../../../../src/shared/fencedDivs/openingParser';

const pandocRejectedShortcutCombinationCases: Array<[string, string]> = [
    ['example 2 block', ':::example_2 {.attr}'],
    ['example 4 block', ':::example_4 {#id4}'],
    ['example 6 block', ':::{.attr} example_6'],
    ['example 7 block', '::: {example_7, .attr}'],
    ['example 1 text on opener', '::: example_1 {.attr} This is example 1'],
    ['example 2 text on opener', ':::example_2 {.attr} This is example 2'],
    ['example 3 text on opener', '::: example_3 {#id3} This is example 3'],
    ['example 4 text on opener', ':::example_4 {#id4} This is example 4'],
    ['example 6 text on opener', ':::{.attr} example_6 This is example 6'],
    ['example 7 text on opener', '::: {example_7, .attr} This is example 7'],
    ['example 1 one-line div', '::: example_1 {.attr} This is example 1 :::'],
    ['example 2 one-line div', ':::example_2 {.attr} This is example 2 :::'],
    ['example 3 one-line div', '::: example_3 {#id3} This is example 3 :::'],
    ['example 4 one-line div', ':::example_4 {#id4} This is example 4 :::'],
    ['example 6 one-line div', ':::{.attr} example_6 This is example 6 :::'],
    ['example 7 one-line div', '::: {example_7, .attr} This is example 7 :::']
];

describe('fenced div parser', () => {
    describe('Pandoc-valid openings', () => {
        it.each([
            ['spaced braced attributes', '::: {.note}', ['note']],
            ['unspaced braced attributes', ':::{.note}', ['note']],
            ['unbraced class', ':::Warning', ['Warning']],
            ['longer opening fence with unbraced class', '::::Warning', ['Warning']],
            ['visual trailing colons after braced attributes', '::: {.note}::::::', ['note']],
            ['spaced visual trailing colons after braced attributes', '::: {.note} ::::::', ['note']],
            ['visual trailing colons after unbraced class', '::: Warning ::::::', ['Warning']],
            ['empty braced attributes', '::: {}', []],
            ['id-only attributes', '::: {#thm:one}', []],
            ['key-value-only attributes', '::: {title="Only metadata"}', []],
            ['unnumbered shorthand', '::: {-}', ['unnumbered']],
            ['unnumbered shorthand with class', '::: {- .note}', ['unnumbered', 'note']],
            ['unnumbered shorthand before key-value', '::: {-key=value}', ['unnumbered']],
            ['classes and an id as key-values', '::: {.a class="b c" id=x}', ['a', 'b', 'c']],
            ['attributes without spaces between them', '::: {.a#x}', ['a']]
        ])('parses %s', (_name, line, expectedClasses) => {
            const parsed = parseFencedDivOpening(line);

            expect(parsed).not.toBeNull();
            expect(parsed?.classes).toEqual(expectedClasses);
        });

        it.each([
            ['{.a clé=v}', { 'clé': 'v' }],
            ["{.a k=a'b}", { k: "a'b" }],
            ['{.a k="x"y=z}', { k: 'x', y: 'z' }],
            ['{.a k=T\\&x}', { k: 'T&x' }],
            ['{.a k="}"}', { k: '}' }],
            ['{.a k=x k=y}', { k: 'x' }]
        ])('parses the key-values of %s', (attributes, keyValues) => {
            const parsed = parseFencedDivOpening(`::: ${attributes}`);

            expect(Object.fromEntries(parsed?.keyValues ?? [])).toEqual({ title: 'A', ...keyValues });
        });

        it('reads an id which is a key-value', () => {
            expect(parseFencedDivOpening('::: {.note id=foo}')?.id).toBe('foo');
        });

        it('uses the last repeated id like Pandoc', () => {
            const parsed = parseFencedDivOpening('::: {.theorem #first #second}');

            expect(parsed?.id).toBe('second');
            expect(parsed?.classes).toEqual(['theorem']);
        });

        it('parses quoted, single-quoted, escaped, and comma-containing key values', () => {
            const parsed = parseFencedDivOpening('::: {.note title="hello world" data-x=\'yes\' escaped="hello \\"world\\"" csv=x,y}');

            expect(parsed?.classes).toEqual(['note']);
            expect(parsed?.keyValues.get('title')).toBe('hello world');
            expect(parsed?.keyValues.get('data-x')).toBe('yes');
            expect(parsed?.keyValues.get('escaped')).toBe('hello "world"');
            expect(parsed?.keyValues.get('csv')).toBe('x,y');
        });

        it('requires a doubled Markdown backslash for escaped ampersands in quoted attributes', () => {
            const singleBackslash = parseFencedDivOpening('::: {.case title="AT\\&T-&.&"}');
            const doubleBackslash = parseFencedDivOpening('::: {.case title="AT\\\\&T-&.&"}');

            expect(singleBackslash?.keyValues.get('title')).toBe('AT&T-&.&');
            expect(doubleBackslash?.keyValues.get('title')).toBe('AT\\&T-&.&');
        });
    });

    describe('readable shorthand openings', () => {
        it('parses classes, id, and key-values when readable shorthand is enabled', () => {
            const parsed = parseFencedDivOpening('::: Theorem #thm data=1');

            expect(parsed?.classes).toEqual(['Theorem']);
            expect(parsed?.id).toBe('thm');
            expect(parsed?.keyValues.get('data')).toBe('1');
        });

        it('treats additional bare tokens as classes', () => {
            const parsed = parseFencedDivOpening('::: Theorem thm compact');

            expect(parsed?.classes).toEqual(['Theorem', 'thm', 'compact']);
            expect(parsed?.id).toBeUndefined();
            expect(parsed?.keyValues.get('title')).toBe('Theorem');
        });

        it('synthesizes title templates from readable numbering classes', () => {
            const nested = parseFencedDivOpening('::: Case &.& #case:nested');
            const front = parseFencedDivOpening('::: & Note #note:front');
            const classEmbedded = parseFencedDivOpening('::: Case_&.& #case:embedded');

            expect(nested?.classes).toEqual(['Case', '&.&']);
            expect(nested?.keyValues.get('title')).toBe('Case &.&');
            expect(front?.classes).toEqual(['&', 'Note']);
            expect(front?.keyValues.get('title')).toBe('& Note');
            expect(classEmbedded?.classes).toEqual(['Case_&.&']);
            expect(classEmbedded?.keyValues.get('title')).toBe('Case &.&');
        });

        it('parses quoted values and trailing visual colons', () => {
            const parsed = parseFencedDivOpening('::: Theorem #thm title="hello world" data-x=\'yes\' ::::::');

            expect(parsed?.classes).toEqual(['Theorem']);
            expect(parsed?.id).toBe('thm');
            expect(parsed?.keyValues.get('title')).toBe('hello world');
            expect(parsed?.keyValues.get('data-x')).toBe('yes');
        });

        it('uses the last repeated id', () => {
            const parsed = parseFencedDivOpening('::: Theorem #first #second');

            expect(parsed?.id).toBe('second');
            expect(parsed?.classes).toEqual(['Theorem']);
        });

        it('parses title text after braced attributes', () => {
            const parsed = parseFencedDivOpening('::: {.class #id} explicit title with space');

            expect(parsed?.classes).toEqual(['class']);
            expect(parsed?.id).toBe('id');
            expect(parsed?.keyValues.get('title')).toBe('explicit title with space');
        });

        it('parses title text before braced attributes', () => {
            const parsed = parseFencedDivOpening('::: explicit title before attributes {.class #id}');

            expect(parsed?.classes).toEqual(['class']);
            expect(parsed?.id).toBe('id');
            expect(parsed?.keyValues.get('title')).toBe('explicit title before attributes');
        });

        it('keeps braced title shorthand disabled when readable shorthand is disabled', () => {
            expect(parseFencedDivOpening(
                '::: {.class #id} explicit title with space',
                { enableReadableFencedDivSyntax: false }
            )).toBeNull();
            expect(parseFencedDivOpening(
                '::: explicit title before attributes {.class #id}',
                { enableReadableFencedDivSyntax: false }
            )).toBeNull();
        });

        it('does not parse readable shorthand when readable shorthand is disabled', () => {
            expect(parseFencedDivOpening(
                '::: Theorem #thm data=1',
                { enableReadableFencedDivSyntax: false }
            )).toBeNull();
        });
    });

    describe('Pandoc-rejected shortcut and inline-content combinations', () => {
        it.each(pandocRejectedShortcutCombinationCases)('does not parse %s', (_name, line) => {
            expect(parseFencedDivOpening(line)).toBeNull();
        });
    });

    describe('Pandoc fallback and invalid openings', () => {
        it.each([
            ['plain braced word', '::: {note}', ['{note}']],
            ['numeric class in braces', '::: {.123}', ['{.123}']],
            ['invalid id character in braces', '::: {#x@}', ['{#x@}']],
            ['comma in single invalid braced token', '::: {.x,}', ['{.x,}']],
            ['braces which are not closed', '::: {.x', ['{.x']]
        ])('treats %s as a literal unbraced class', (_name, line, expectedClasses) => {
            const parsed = parseFencedDivOpening(line);

            expect(parsed).not.toBeNull();
            expect(parsed?.classes).toEqual(expectedClasses);
            expect(parsed?.id).toBeUndefined();
            expect([...(parsed?.keyValues.keys() ?? [])]).toEqual(['title']);
        });

        it.each([
            ['one-space indented opening', ' ::: {.note}'],
            ['two-space indented opening', '  ::: {.note}'],
            ['tab-indented opening', '\t::: {.note}'],
            ['key which starts with a colon', '::: {.a :k=v}'],
            ['quoted value which starts with a space', '::: {.a k=" x"}'],
            ['comma-separated braced attributes', '::: {.note, #id}'],
            ['invalid key with whitespace in braced attributes', '::: {.note @x=y}'],
            ['closing-only fence', '::::']
        ])('does not parse %s', (_name, line) => {
            expect(parseFencedDivOpening(line)).toBeNull();
        });
    });

    describe('closings', () => {
        it.each([':::', ':::::', ':::   '])('parses %s as a closing fence', line => {
            expect(isFencedDivClosing(line)).toBe(true);
        });

        it.each([' :::', '::: end', '::'])('rejects %s as a closing fence', line => {
            expect(isFencedDivClosing(line)).toBe(false);
        });
    });

    describe('text of shorthand openings', () => {
        const read = (line: string) => {
            const parsed = parseFencedDivOpening(line);
            return parsed && [parsed.classes, parsed.keyValues.get('title')];
        };

        it.each([
            ['::: The *main* `c` $x$ [l](u) {.x}', ['x'], 'The main c x l'],
            ['::: {.x} One -- two... \\*three\\*', ['x'], 'One \u2013 two\u2026 *three*'],
            ['::: a_b 2*3*4 {.x}', ['x'], 'a_b 234'],
            ['::: AT\\\\&T & {.x}', ['x'], 'AT\\&T &'],
            ['::: a *b* title="AT\\\\&T *&*"', ['a', 'b'], 'AT\\&T &'],
            ['::: a b title="AT\\&T"', ['a', 'b'], 'AT&T']
        ])('shows the title of %s like Pandoc', (line, classes, title) => {
            expect(read(line)).toEqual([classes, title]);
        });

        it('keeps the text of native attributes', () => {
            expect(read('::: {.x title="*a* -- b"}')).toEqual([['x'], '*a* -- b']);
        });

        it.each([
            '::: {.x title="A" title="B"}', '::: {.x title="A"} B', '::: B {.x title="A"}'
        ])('uses the first title attribute of %s', line => {
            expect(read(line)?.[1]).toBe('A');
        });

        it('does not take braces with spaces for a class', () => {
            expect(read('::: {.& }')).toBeNull();
        });
    });

    describe('lines before openings', () => {
        it.each(['', '# Heading', '---', '<div>x</div>'])('allows an opening after "%s"', line => {
            expect(allowsFencedDivOpeningAfterLine(line)).toBe(true);
        });

        it.each(['paragraph', '- list item', '> quote', '<span>x</span>'])('allows none after "%s"', line => {
            expect(allowsFencedDivOpeningAfterLine(line)).toBe(false);
        });
    });
});
