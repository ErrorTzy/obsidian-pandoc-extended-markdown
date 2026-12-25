import { MarkdownPostProcessorContext, TFile } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { normalizeNativeListText } from '../../../src/reading-mode/features/native-lists/sourceLine';
import { processReadingMode } from '../../../src/reading-mode/processor';
import * as inlineSpans from '../../../src/shared/textStyles/inlineSpans';
import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';

const S = '<span class="smallcaps pem-smallcaps">';
const U = '<u class="pem-underline">';
const DOCUMENT_PATH = 'text-styles.md';

interface RenderOptions {
    lines?: [start: number, end: number];
    settings?: Partial<PandocExtendedMarkdownSettings>;
}

/** Get the content without the marks of characters after a backslash. */
function getHtml(element: HTMLElement): string {
    element.querySelectorAll('.pem-escaped-text').forEach(mark => mark.replaceWith(...Array.from(mark.childNodes)));
    return element.innerHTML;
}

/** Process what Obsidian would make of a section of the source. */
function render(source: string, html: string, { lines, settings = {} }: RenderOptions = {}): string {
    const element = document.createElement('div');
    element.innerHTML = html;
    const [lineStart, lineEnd] = lines ?? [0, source.split('\n').length - 1];
    void processReadingMode(element, {
        sourcePath: DOCUMENT_PATH,
        docId: 'test',
        frontmatter: null,
        addChild: jest.fn(),
        getSectionInfo: () => ({ text: source, lineStart, lineEnd })
    } as unknown as MarkdownPostProcessorContext, createProcessorConfig({}, settings));
    return getHtml(element);
}

describe('text styles in reading mode', () => {
    afterEach(() => {
        pluginStateManager.clearAllStates();
        document.body.replaceChildren();
    });

    it.each([
        ['small caps', '[a]{.smallcaps} b', '<p>[a]{.smallcaps} b</p>', `<p>${S}a</span> b</p>`],
        ['formatted text', '**[a *b*]{.smallcaps}**', '<p><strong>[a <em>b</em>]{.smallcaps}</strong></p>',
            `<p><strong>${S}a <em>b</em></span></strong></p>`],
        ['nested styles', '[a [b]{.smallcaps}]{.ul .smallcaps}', '<p>[a [b]{.smallcaps}]{.ul .smallcaps}</p>',
            `<p>${U}${S}a ${S}b</span></span></u></p>`],
        ['headings', '# [a]{.smallcaps}', '<h1 data-heading="[a]{.smallcaps}">[a]{.smallcaps}</h1>',
            `<h1 data-heading="[a]{.smallcaps}">${S}a</span></h1>`],
        ['lines', '[a\nb]{.smallcaps}', '<p>[a<br>\nb]{.smallcaps}</p>', `<p>${S}a<br>\nb</span></p>`],
        ['callouts', '> [!note] [a]{.smallcaps}\n> [b]{.smallcaps}',
            '<div class="callout"><div class="callout-title-inner">[a]{.smallcaps}</div><p>[b]{.smallcaps}</p></div>',
            `<div class="callout"><div class="callout-title-inner">${S}a</span></div><p>${S}b</span></p></div>`],
        ['HTML spans', '<span class="smallcaps">a</span>', '<p><span class="smallcaps">a</span></p>', `<p>${S}a</span></p>`],
        ['HTML blocks', '<div>[a]{.smallcaps}</div>', '<div>[a]{.smallcaps}</div>', `<div>${S}a</span></div>`]
    ])('shows %s', (_name, source, html, expected) => {
        expect(render(source, html)).toBe(expected);
    });

    it.each([
        ['an escaped bracket', '\\[a]{.smallcaps}', '<p>[a]{.smallcaps}</p>'],
        ['escaped attributes', '[a]\\{.smallcaps}', '<p>[a]{.smallcaps}</p>'],
        ['code', '`[a]{.smallcaps}`', '<p><code>[a]{.smallcaps}</code></p>'],
        ['code blocks', '```\n[a]{.smallcaps}\n```', '<pre><code>[a]{.smallcaps}</code></pre>'],
        ['math', '$[a]{.smallcaps}$', '<p><span class="math">[a]{.smallcaps}</span></p>'],
        ['raw TeX', '\\textbf{[a]{.smallcaps}}', '<p>\\textbf{[a]{.smallcaps}}</p>'],
        ['a link with a destination', '[a](u){.smallcaps}', '<p><a class="internal-link" href="u">a</a>{.smallcaps}</p>'],
        ['other classes', '[a]{.small-caps}', '<p>[a]{.small-caps}</p>']
    ])('keeps the brackets of %s', (_name, source, html) => {
        expect(render(source, html)).toBe(html);
    });

    it.each([
        ['underline', '<span class="underline">a <em>b</em></span>', `${U}a <em>b</em></u>`],
        ['the short class', '<span class="ul">a</span>', `${U}a</u>`],
        ['repeated classes', '<span class="ul ul">a</span>', `${U}${U}a</u></u>`],
        ['both styles', '<span class="underline smallcaps">a</span>', `${U}${S}a</span></u>`],
        ['a small caps declaration', '<span style="font-variant: small-caps">a</span>', `${S}a</span>`],
        ['other attributes', '<span class="x ul y" id="i" title="t" data-k="v" foo="w">a</span>',
            `<span id="i" class="x y" title="t" data-k="v" data-foo="w">${U}a</u></span>`],
        ['another declaration', '<span class="ul" style="color:red">a</span>', `<span style="color:red">${U}a</u></span>`],
        ['classes of elements', '<span class="mark ul">a</span>', `<mark>${U}a</u></mark>`],
        ['nested spans', '<span class="ul">a <span class="ul">b</span> [c]{.ul}</span> [d <span class="ul">e</span>]{.ul}',
            `${U}a ${U}b</u> ${U}c</u></u> ${U}d ${U}e</u></u>`],
        ['spans in a code element', '<code><span class="ul">a</span></code>', `<code>${U}a</u></code>`],
        ['preformatted text', '<pre><b><span class="ul">a</span></b></pre>', '<pre><b><span class="ul">a</span></b></pre>'],
        ['other classes', '<span class="Underline">a</span><u>b</u>', '<span class="Underline">a</span><u>b</u>']
    ])('replaces HTML with the elements of Pandoc for %s', (_name, html, expected) => {
        expect(render(html, `<div>${html}</div>`)).toBe(`<div>${expected}</div>`);
    });

    it.each([
        ['spans', '[a]{.ul}[b]{.underline}[c]{.ul}', `${U}abc</u>`],
        ['HTML', '[a]{.ul}<span class="ul">b</span><span class="underline">c</span>', `${U}abc</u>`],
        ['spans in other spans', '[[a]{.ul}[b]{.ul}]{.ul}', `${U}${U}ab</u></u>`],
        ['the outer spans only', '[[a]{.ul}]{.ul}<span class="ul">[b]{.ul}</span>', `${U}${U}a</u>${U}b</u></u>`],
        ['spans with small caps', '[a]{.ul .smallcaps}[b]{.ul}', `${U}${S}a</span>b</u>`],
        ['no separate spans', '[a]{.ul} [b]{.ul}, [c]{.ul}<br>[d]{.ul}', `${U}a</u> ${U}b</u>, ${U}c</u><br>${U}d</u>`],
        ['no spans with attributes', '[a]{.ul .x}[b]{.ul}', `<span class="x">${U}a</u></span>${U}b</u>`],
        ['no small caps', '[a]{.smallcaps}[b]{.smallcaps}', `${S}a</span>${S}b</span>`],
        ['no other elements', '<u>a</u>[b]{.ul}<strong>[c]{.ul}</strong>[d]{.ul}',
            `<u>a</u>${U}b</u><strong>${U}c</u></strong>${U}d</u>`]
    ])('joins underlined text without anything in between: %s', (_name, source, expected) => {
        expect(render(source, `<p>${source}</p>`)).toBe(`<p>${expected}</p>`);
    });

    it('tells equal text in one section apart', () => {
        const source = '- `[a]{.smallcaps}`\n- \\[a]{.smallcaps}\n- [a]{.smallcaps}\n- [a]{.smallcaps}';
        const text = '[a]{.smallcaps}';

        expect(render(source, `<p><code>${text}</code></p><p>${text}</p><p>${text}</p><p>${text}</p>`))
            .toBe(`<p><code>${text}</code></p><p>${text}</p><p>${S}a</span></p><p>${S}a</span></p>`);
    });

    it('only reads the lines of the section', () => {
        const source = '\\[a]{.smallcaps}\n\n[a]{.smallcaps}';
        const html = '<p>[a]{.smallcaps}</p>';

        expect(render(source, html, { lines: [0, 0] })).toBe(html);
        expect(render(source, html, { lines: [2, 2] })).toBe(`<p>${S}a</span></p>`);
    });

    it('finds the text of footnotes, which Obsidian shows in one section', () => {
        const source = [
            '\\[a]{.smallcaps}[^1] x^[note [b]{.smallcaps}]', '', '[^1]: [a]{.smallcaps} \\[c]{.smallcaps}'
        ].join('\n');
        const notes = '<section class="footnotes"><ol><li><p>[a]{.smallcaps} [c]{.smallcaps}</p></li>' +
            '<li><p>note [b]{.smallcaps}</p></li></ol></section>';

        expect(render(source, '<p>[a]{.smallcaps}</p>', { lines: [0, 0] })).toBe('<p>[a]{.smallcaps}</p>');
        expect(render(source, notes, { lines: [0, 0] })).toBe(
            `<section class="footnotes"><ol><li><p>${S}a</span> [c]{.smallcaps}</p></li>` +
            `<li><p>note ${S}b</span></p></li></ol></section>`);
    });

    it('keeps attributes on an element around the small caps', () => {
        const source = '[a]{.smallcaps #i .x k="*v*" onclick="y"}';
        const html = '<p>[a]{.smallcaps <a class="tag" href="#i">#i</a> .x k="<em>v</em>" onclick="y"}</p>';

        expect(render(source, html))
            .toBe(`<p><span id="i" class="x" data-k="*v*">${S}a</span></span></p>`);
    });

    it('replaces references by the text which Pandoc sees, but keeps wikilinks', () => {
        const source = '[ref]{.smallcaps} [[Page|p]]{.smallcaps}\n\n[ref]: https://example.com';
        const html = '<p><a class="external-link" href="https://example.com">ref</a>{.smallcaps} ' +
            '<a class="internal-link" href="Page">p</a>{.smallcaps}</p>';

        expect(render(source, html, { lines: [0, 0] }))
            .toBe(`<p>${S}ref</span> ${S}<a class="internal-link" href="Page">p</a></span></p>`);
    });

    it('works along with the other inline syntax', () => {
        expect(render(
            'H~[2]{.smallcaps k="a b"}~O [x^2]{.smallcaps}y^3^ [a -- b]{.smallcaps}',
            '<p>H~[2]{.smallcaps k="a b"}~O [x^2]{.smallcaps}y^3^ [a -- b]{.smallcaps}</p>'
        )).toBe(`<p>H<sub class="pem-subscript"><span data-k="a b">${S}2</span></span></sub>O ` +
            `${S}x^2</span>y<sup class="pem-superscript">3</sup> ` +
            `${S}a <span class="pem-smart-dash">–</span> b</span></p>`);
    });

    it('styles references whose text the plugin has replaced', () => {
        const source = '(@ex) Example\n\nSee \\[x (@ex)]{.smallcaps} [(@ex)]{.smallcaps}';
        render(source, '<p>(@ex) Example</p>', { lines: [0, 0] });
        const html = render(source, '<p>See [x (@ex)]{.smallcaps} [(@ex)]{.smallcaps}</p>', { lines: [2, 2] });

        expect(html).toContain('See [x <span class="pem-example-reference"');
        expect(html).toMatch(/<span class="smallcaps pem-smallcaps"><span class="pem-example-reference"[^>]*>\(1\)<\/span><\/span><\/p>$/);
    });

    it.each([true, false])('leaves the opening line of a fenced div as it is', enableFencedDivs => {
        const opening = '::: {.note title="[a]{.smallcaps}"}';
        const element = document.createElement('div');
        element.innerHTML = render(
            `${opening}\n[a]{.smallcaps}\n:::`,
            `<p>${opening}<br>\n[a]{.smallcaps}<br>\n:::</p>`,
            { settings: { enableFencedDivs } }
        );

        expect(element.querySelector('.pem-fenced-div')?.getAttribute('title') ?? null)
            .toBe(enableFencedDivs ? '[a]{.smallcaps}' : null);
        expect(element.querySelectorAll('p .smallcaps')).toHaveLength(1);
    });

    it('follows the setting of each style', () => {
        const source = '[a]{.smallcaps} [b]{.ul}';
        const html = '<p>[a]{.smallcaps} [b]{.ul}</p>';

        expect(render(source, html, { settings: { enableSmallCaps: false } }))
            .toBe(`<p>[a]{.smallcaps} ${U}b</u></p>`);
        expect(render(source, html, { settings: { enableUnderline: false } }))
            .toBe(`<p>${S}a</span> [b]{.ul}</p>`);
        expect(render('x', '<p><span class="smallcaps">x</span></p>', { settings: { enableSmallCaps: false } }))
            .toBe('<p><span class="smallcaps">x</span></p>');
        expect(render('x', '<p><span class="underline">x</span></p>', { settings: { enableUnderline: false } }))
            .toBe('<p><span class="underline">x</span></p>');
    });

    it('reads the file of an embedded note, which has no section', async () => {
        const source = '\\[a]{.smallcaps}\n\n[a]{.smallcaps}';
        const embed = document.createElement('div');
        embed.className = 'internal-embed';
        const element = embed.appendChild(document.createElement('div'));
        element.innerHTML = '<p>[a]{.smallcaps}</p><p>[a]{.smallcaps}</p>';
        const app = {
            vault: {
                getAbstractFileByPath: (path: string) => ({ path }) as TFile,
                cachedRead: () => Promise.resolve(source)
            }
        };
        const context = {
            sourcePath: DOCUMENT_PATH,
            docId: 'test',
            addChild: jest.fn(),
            getSectionInfo: () => null
        } as unknown as MarkdownPostProcessorContext;

        await processReadingMode(element, context, createProcessorConfig({}, { enableDefinitionLists: false }), app);
        expect(getHtml(element)).toBe(`<p>[a]{.smallcaps}</p><p>${S}a</span></p>`);
    });

    it('styles text of an unknown source by its look', () => {
        const element = document.createElement('div');
        element.innerHTML = '<p>[a]{.smallcaps}</p>';
        void processReadingMode(element, {
            sourcePath: DOCUMENT_PATH,
            addChild: jest.fn(),
            getSectionInfo: () => null
        } as unknown as MarkdownPostProcessorContext, createProcessorConfig({}, {}));

        expect(element.innerHTML).toBe(`<p>${S}a</span></p>`);
    });

    it('compares list items regardless of their styles', () => {
        expect(normalizeNativeListText('a [b [c]{.ul}]{.smallcaps #i} d')).toBe('a b c d');
        expect(normalizeNativeListText('a [b]{.x} d')).toBe('a [b]{.x} d');
    });

    it('keeps the text of a document which cannot be parsed', () => {
        const parse = jest.spyOn(inlineSpans, 'findStyledSpans').mockImplementation(() => {
            throw new RangeError('Maximum call stack size exceeded');
        });

        expect(render('x^2^ [unparsed]{.ul}', '<p>x^2^ [unparsed]{.ul}</p>'))
            .toBe('<p>x<sup class="pem-superscript">2</sup> [unparsed]{.ul}</p>');
        parse.mockRestore();
    });

    it('shows a note with thousands of nested brackets', () => {
        const brackets = `${'['.repeat(5000)}a${']'.repeat(5000)}`;
        const source = `${brackets} [b]{.underline}\n\n[c]{.underline}`;

        expect(render(source, '<p>[c]{.underline}</p>', { lines: [2, 2] })).toBe(`<p>${U}c</u></p>`);
        expect(render(source, `<p>${brackets} [b]{.underline}</p>`, { lines: [0, 0] }))
            .toBe(`<p>${brackets} ${U}b</u></p>`);
    });
});
