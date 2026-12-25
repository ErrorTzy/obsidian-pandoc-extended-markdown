import { BracketReader } from '../../../../src/shared/inline/bracketReader';
import { findInlineSpans } from '../../../../src/shared/textStyles/inlineSpans';
import {
    appendStyledText,
    renderBlockTextStyles,
    renderInlineTextStyles
} from '../../../../src/shared/textStyles/textStyleMarkup';
import { styleRenderedContent } from '../../../../src/shared/textStyles/renderedTextStyles';
import { getEnabledTextStyles, TEXT_STYLES } from '../../../../src/shared/textStyles/textStyles';
import { normalizeSettings } from '../../../../src/shared/types/settingsTypes';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';
import { describeStyledText, findSpans } from '../../../fixtures/textStyles';

const U = '<u class="pem-underline">';
const S = '<span class="smallcaps pem-smallcaps">';

function getKinds(text: string): string[] {
    return findInlineSpans(text, TEXT_STYLES).map(({ kind, from, to }) => `${kind} ${text.slice(from, to)}`);
}

describe('inline spans', () => {
    it('separates the content from the delimiters', () => {
        const text = 'x [ a b ]{.underline #id} y';
        const [span] = findInlineSpans(text, TEXT_STYLES);

        expect(text.slice(span.from, span.to)).toBe('[ a b ]{.underline #id}');
        expect(text.slice(span.contentFrom, span.contentTo)).toBe(' a b ');
    });

    it('reports links, wikilinks, and math within styled text', () => {
        expect(getKinds('$y$ [l](u) [[W]] [a $x$ [l](u) [[N|t]] b]{.ul}')).toEqual([
            'styled [a $x$ [l](u) [[N|t]] b]{.ul}',
            'math $x$',
            'link [l](u)',
            'wikilink [[N|t]]'
        ]);
    });

    it.each([
        ['[x [[a[b]c]] y]{.ul}', '[[a[b]c]]', 'a[b]c'],
        ['[x [[|b]] y]{.ul}', '[[|b]]', '|b'],
        ['[x [[a|b[c]d]] y]{.ul}', '[[a|b[c]d]]', 'b[c]d'],
        ['[x [[a|b|c]] y]{.ul}', '[[a|b|c]]', 'b|c']
    ])('reports the wikilink in %s', (text, link, shown) => {
        const span = findInlineSpans(text, TEXT_STYLES).find(({ kind }) => kind === 'wikilink');

        expect(text.slice(span?.from, span?.to)).toBe(link);
        expect(text.slice(span?.contentFrom, span?.contentTo)).toBe(shown);
    });

    it('reports a link around styled text', () => {
        const spans = findInlineSpans('[a [b]{.ul}](<my url> "title") [c](d)', TEXT_STYLES);

        expect(spans.map(({ kind, inLink, target }) => ({ kind, inLink, target }))).toEqual([
            { kind: 'link', inLink: false, target: 'my url' },
            { kind: 'styled', inLink: true, target: undefined }
        ]);
    });

    it('keeps an escaped space at the end of the content', () => {
        const text = '[a\\ ]{.underline}';
        const [span] = findInlineSpans(text, TEXT_STYLES);

        expect(text.slice(span.contentFrom, span.contentTo)).toBe('a\\ ');
    });

    it('finds the end of brackets with attributes', () => {
        const getEnd = (text: string): number | null =>
            new BracketReader(text).getAttributedInlineEnd(0);

        expect(getEnd('[a]{.x} b')).toBe(7);
        expect(getEnd('[a](u){.x} b')).toBe(10);
        expect(getEnd('[a] {.x}')).toBeNull();
        expect(getEnd('a [b]{.x}')).toBeNull();
    });

    it('reads a long unclosed bracket sequence quickly', () => {
        const text = `${'[a '.repeat(400)}]{.underline}`;
        const start = performance.now();

        expect(findInlineSpans(text, TEXT_STYLES)).toHaveLength(1);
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
        ['# A [a]{.ul}\n\n| x [b]{.ul}\n\nTerm [c]{.ul}\n:   d [e]{.ul}', ['a', 'b', 'c', 'e'].map(text => `underline: ${text}`)],
        ['```\n[a]{.ul}\n```\n\n$$\n[b]{.ul}\n$$\n\n    [c]{.ul}', []],
        ['::: x\n[a]{.ul}\n:::\n\n[^1]: [b]{.ul}\n\n    [c]{.ul}',
            ['a', 'b', 'c'].map(text => `underline: ${text}`)],
        ['# [a]{.smallcaps}\n\n```\n[b]{.smallcaps}\n```\n\n> [c]{.ul .smallcaps}',
            ['smallcaps: a', 'underline: c', 'smallcaps: c']]
    ])('finds styled text in %j', (markdown, expected) => {
        expect(describeStyledText(markdown)).toEqual(expected);
    });
});

describe('styled markup', () => {
    it('writes inline source as HTML', () => {
        expect(renderInlineTextStyles(
            'a [b [c]{.smallcaps} `[d]{.ul}`]{.underline} [e]{.ul .smallcaps}', TEXT_STYLES))
            .toBe(`a ${U}b ${S}c</span> \`[d]{.ul}\`</u> ${U}${S}e</span></u>`);
    });

    it('writes other attributes to an element around the styles', () => {
        expect(renderInlineTextStyles(
            '[a]{.smallcaps #i .x k="\\"&" onclick="b" title="t"} [b]{.y .mark .x .kbd .z .smallcaps}', TEXT_STYLES))
            .toBe(`<span id="i" class="x" data-k="&quot;&amp;" title="t">${S}a</span></span> ` +
                `<mark class="z x"><kbd>${S}b</span></kbd></mark>`);
    });

    it('writes blocks as HTML', () => {
        expect(renderBlockTextStyles(
            '- [a\n  b]{.ul} [d]{.smallcaps}\n\n```\n[c]{.ul}\n```', ALL_TABLE_OPTIONS, TEXT_STYLES))
            .toBe(`- ${U}a\n  b</u> ${S}d</span>\n\n\`\`\`\n[c]{.ul}\n\`\`\``);
    });

    it('adds nested styled text to an element', () => {
        const element = document.createElement('sup');
        appendStyledText(element, 'a[b[c]{.smallcaps}]{.underline}<d>[e]{.smallcaps .ul}', TEXT_STYLES);

        expect(element.innerHTML)
            .toBe(`a${U}b${S}c</span></u>&lt;d&gt;${S}${U}e</u></span>`);
    });

    it.each([
        ['a [b]{.ul}', `a ${U}b</u>`],
        ['[b]{.ul}', `${U}b</u>`],
        ['[a]{.ul}[b]{.ul} c', `${U}a</u>${U}b</u> c`],
        ['[one <strong>two</strong>]{.underline} x', `${U}one <strong>two</strong></u> x`],
        ['[<em>a</em> <code>]{.ul}</code>]{.ul}', `${U}<em>a</em> <code>]{.ul}</code></u>`],
        ['[a [b]{.ul} c]{.ul}', `${U}a ${U}b</u> c</u>`],
        ['[[b]{.smallcaps}]{.smallcaps}', `${S}${S}b</span></span>`],
        ['[<em>a</em>]{.ul}', `${U}<em>a</em></u>`],
        ['<em>[a</em> b]{.ul}', `${U}<em>a</em> b</u>`],
        ['[a]{.ul <a class="tag" href="#i">#i</a>}', `<span id="i">${U}a</u></span>`],
        ['[<a class="internal-link">a</a>]{.ul} <a class="internal-link">b</a>{.ul}',
            `${U}<a class="internal-link">a</a></u> <a class="internal-link">b</a>{.ul}`],
        ['[a [b]{.smallcaps} <em>c]{.ul</em>}', `${U}a ${S}b</span> <em>c</em></u>`],
        ['[a]{style="font-variant:small-caps"}', `${S}a</span>`],
        ['[<em>a</em> b]{.ul .smallcaps}', `${U}${S}<em>a</em> b</span></u>`],
        ['<code>[a]{.ul}</code> [b] {.ul}', '<code>[a]{.ul}</code> [b] {.ul}'],
        // Like Pandoc, which keeps spans without text.
        ['a[]{.ul}b', `a${U}</u>b`],
        // Styled text cannot continue in another block.
        ['<p>[a</p><p>b]{.ul} [c]{.ul}</p>', `<p>[a</p><p>b]{.ul} ${U}c</u></p>`],
        ['<ul><li>[a <ul><li>b]{.ul}</li></ul>c]{.ul}</li></ul>',
            '<ul><li>[a <ul><li>b]{.ul}</li></ul>c]{.ul}</li></ul>'],
        ['<p>[a<br>b]{.smallcaps}</p><pre><code>[c]{.ul}</code></pre>',
            `<p>${S}a<br>b</span></p><pre><code>[c]{.ul}</code></pre>`]
    ])('styles the rendered content %s', (html, expected) => {
        const element = document.createElement('div');
        element.innerHTML = html;
        styleRenderedContent(element, TEXT_STYLES);

        expect(element.innerHTML).toBe(expected);
    });
});

describe('enabled styles', () => {
    it('follows the setting of each style', () => {
        const getStyles = (settings: Parameters<typeof normalizeSettings>[0]): string[] =>
            getEnabledTextStyles(normalizeSettings(settings));

        expect(getStyles({})).toEqual(['underline', 'smallcaps']);
        expect(getStyles({ enableUnderline: false })).toEqual(['smallcaps']);
        expect(getStyles({ enableSmallCaps: false })).toEqual(['underline']);
    });

    it('leaves out disabled styles, but reads the text in them', () => {
        const spans = findInlineSpans('[a [b]{.ul .smallcaps}]{.ul} [c]{.ul}', ['smallcaps']);

        expect(spans.map(({ from, styles }) => ({ from, styles })))
            .toEqual([{ from: 3, styles: ['smallcaps'] }]);
    });
});
