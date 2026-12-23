import { findInlineSpans, getAttributedInlineEnd } from '../../../../src/shared/underline/inlineSpans';
import {
    appendUnderlinedText,
    renderBlockUnderlines,
    renderInlineUnderlines,
    underlineRenderedContent
} from '../../../../src/shared/underline/underlineMarkup';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';
import { describeUnderlines, findSpans } from '../../../fixtures/underlines';

const U = '<u class="pem-underline">';

function getKinds(text: string): string[] {
    return findInlineSpans(text).map(({ kind, from, to }) => `${kind} ${text.slice(from, to)}`);
}

describe('inline spans', () => {
    it('separates the content from the delimiters', () => {
        const text = 'x [ a b ]{.underline #id} y';
        const [span] = findInlineSpans(text);

        expect(text.slice(span.from, span.to)).toBe('[ a b ]{.underline #id}');
        expect(text.slice(span.contentFrom, span.contentTo)).toBe('a b');
    });

    it('reports links, wikilinks, and math within underlined text', () => {
        expect(getKinds('$y$ [l](u) [[W]] [a $x$ [l](u) [[N|t]] b]{.ul}')).toEqual([
            'underline [a $x$ [l](u) [[N|t]] b]{.ul}',
            'math $x$',
            'link [l](u)',
            'wikilink [[N|t]]'
        ]);
    });

    it('reports a link around underlined text', () => {
        const spans = findInlineSpans('[a [b]{.ul}](<my url> "title") [c](d)');

        expect(spans.map(({ kind, inLink, target }) => ({ kind, inLink, target }))).toEqual([
            { kind: 'link', inLink: false, target: 'my url' },
            { kind: 'underline', inLink: true, target: undefined }
        ]);
    });

    it('keeps an escaped space at the end of the content', () => {
        const text = '[a\\ ]{.underline}';
        const [span] = findInlineSpans(text);

        expect(text.slice(span.contentFrom, span.contentTo)).toBe('a\\ ');
    });

    it('finds the end of brackets with attributes', () => {
        expect(getAttributedInlineEnd('[a]{.x} b', 0)).toBe(7);
        expect(getAttributedInlineEnd('[a](u){.x} b', 0)).toBe(10);
        expect(getAttributedInlineEnd('[a] {.x}', 0)).toBeNull();
        expect(getAttributedInlineEnd('a [b]{.x}', 0)).toBeNull();
    });

    it('reads a long unclosed bracket sequence quickly', () => {
        const text = `${'[a '.repeat(400)}]{.underline}`;
        const start = performance.now();

        expect(findInlineSpans(text)).toHaveLength(1);
        expect(performance.now() - start).toBeLessThan(1000);
    });
});

describe('document spans', () => {
    it('leaves container markup out of the ranges of each line', () => {
        const markdown = '> - a [b\n>   c]{.underline\n>   .x} d';
        const [span] = findSpans(markdown);
        const getText = (ranges: Array<{ from: number; to: number }>): string[] =>
            ranges.map(({ from, to }) => markdown.slice(from, to));

        expect(getText(span.opening)).toEqual(['[']);
        expect(getText(span.content)).toEqual(['b', 'c']);
        expect(getText(span.closing)).toEqual([']{.underline', '.x}']);
    });

    it('maps offsets after tabs', () => {
        const markdown = '-\ta\t[b]{.underline}';
        const [span] = findSpans(markdown);

        expect(markdown.slice(span.from, span.to)).toBe('[b]{.underline}');
    });

    it.each([
        ['# A [a]{.ul}\n\n| x [b]{.ul}\n\nTerm [c]{.ul}\n:   d [e]{.ul}', ['a', 'b', 'c', 'e']],
        ['```\n[a]{.ul}\n```\n\n$$\n[b]{.ul}\n$$\n\n    [c]{.ul}', []],
        ['::: x\n[a]{.ul}\n:::\n\n[^1]: [b]{.ul}\n\n    [c]{.ul}', ['a', 'b', 'c']]
    ])('finds underlined text in %j', (markdown, expected) => {
        expect(describeUnderlines(markdown)).toEqual(expected);
    });
});

describe('underline markup', () => {
    it('writes inline source as HTML', () => {
        expect(renderInlineUnderlines('a [b [c]{.ul} `[d]{.ul}`]{.underline} e'))
            .toBe(`a ${U}b ${U}c</u> \`[d]{.ul}\`</u> e`);
    });

    it('writes blocks as HTML', () => {
        expect(renderBlockUnderlines('- [a\n  b]{.ul}\n\n```\n[c]{.ul}\n```', ALL_TABLE_OPTIONS))
            .toBe(`- ${U}a\n  b</u>\n\n\`\`\`\n[c]{.ul}\n\`\`\``);
    });

    it('adds nested underlined text to an element', () => {
        const element = document.createElement('sup');
        appendUnderlinedText(element, 'a[b[c]{.ul}]{.underline}<d>');

        expect(element.innerHTML).toBe(`a${U}b${U}c</u></u>&lt;d&gt;`);
    });

    it.each([
        ['a [b]{.ul}', `a ${U}b</u>`],
        ['[b]{.ul}', `${U}b</u>`],
        ['[a]{.ul}[b]{.ul} c', `${U}a</u>${U}b</u> c`],
        ['[one <strong>two</strong>]{.underline} x', `${U}one <strong>two</strong></u> x`],
        ['[<em>a</em> <code>]{.ul}</code>]{.ul}', `${U}<em>a</em> <code>]{.ul}</code></u>`],
        ['[a [b]{.ul} c]{.ul}', `${U}a ${U}b</u> c</u>`],
        ['<code>[a]{.ul}</code> [b] {.ul}', '<code>[a]{.ul}</code> [b] {.ul}'],
        ['a[]{.ul}b', 'ab']
    ])('underlines the rendered content %s', (html, expected) => {
        const element = document.createElement('div');
        element.innerHTML = html;
        underlineRenderedContent(element);

        expect(element.innerHTML.replace(/<(\w+)[^>]*><\/\1>/g, '')).toBe(expected);
    });
});
