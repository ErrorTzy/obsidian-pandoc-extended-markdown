import { browser, expect } from '@wdio/globals';

import { describeBlocks } from '../helpers/pandocBlockStructure';
import {
    ReadingModeCase,
    renderInReadingMode,
    renderWithPandoc
} from '../helpers/pandocTableStructure';

const SC = '[Small caps]{.smallcaps}';
/** Several forms of a span, which any container has to keep apart. */
const SPANS = `a ${SC} b [c *d* \`e\` $f$]{.smallcaps} \\[g]{.smallcaps} \`[h]{.smallcaps}\``;

const INLINE: Record<string, string> = {
    'a span': `${SC}\n\na ${SC}, b.`,
    'several spans': `[a]{.smallcaps}[b]{.smallcaps} [a]{.smallcaps} c`,
    'spaces and an empty span': 'x [ a ]{.smallcaps} y []{.smallcaps} z [ ]{.smallcaps}',
    'other formatting': '**[a]{.smallcaps}** *b [c]{.smallcaps}* ~~[d]{.smallcaps}~~ [**e** *f*]{.smallcaps} [~~g~~]{.smallcaps}',
    'underlined text': '[a]{.underline} [b]{.underline .smallcaps} [c]{.smallcaps .ul} [d [e]{.ul} f]{.smallcaps}',
    'nested spans': '[a [b]{.smallcaps} c]{.smallcaps} [[d]{.smallcaps}]{.smallcaps}',
    'attributes': '[a]{.smallcaps #my-id .foo .bar key="v w" title="*t*"} [b]{style="font-variant: small-caps"} ' +
        '[c]{.smallcaps style="color:red"} [d]{.smallcaps -} [e]{.foo .mark .bar .kbd .smallcaps}',
    'attributes with syntax': '[a]{.smallcaps k="x--y" l="H~2~O" m="`c`" n="<b>"}',
    'escapes': '\\[a]{.smallcaps} [a\\]{.smallcaps} [a]\\{.smallcaps} [a]{.smallcaps} [\\[b\\]]{.smallcaps} [a\\*b\\*]{.smallcaps}',
    'code': '`[a]{.smallcaps}` [`a`]{.smallcaps} [a `{.smallcaps}` b]{.smallcaps} ``[a]{.smallcaps} ` ``',
    'math': '$[a]{.smallcaps}$ [$a$]{.smallcaps} [a $b$ c]{.smallcaps}\n\n$$[a]{.smallcaps}$$',
    'display math in a span': '[a $$b$$ c]{.smallcaps}',
    'links': '[a [b](u) c]{.smallcaps} [d [e]{.smallcaps} f](u) [[g](u)]{.smallcaps}',
    'images': '[a ![b](u.png) c]{.smallcaps}',
    'reference links': '[ref]{.smallcaps} [a [ref] b]{.smallcaps} [c [d]{.smallcaps}][ref]\n\n[ref]: https://example.com',
    'subscripts and superscripts': 'H~[2]{.smallcaps}~O x^a[b]{.smallcaps}^ [H~2~O x^2^]{.smallcaps} y~[2]{.smallcaps k=v}~ ' +
        '[x^2]{.smallcaps}y^3^',
    'dashes': '[a -- b --- c]{.smallcaps} -- [d]{.smallcaps}',
    'line breaks': `x [a\nb]{.smallcaps} y\n[c]{.smallcaps\n#id} [d  \ne]{.smallcaps}\nz`,
    'incomplete spans': '[a {.smallcaps} b]{.smallcaps [c] {.smallcaps} ](d){.smallcaps}',
    'HTML': '<span class="smallcaps">a *b*</span> <b>[c]{.smallcaps}</b> [d <i>e</i>]{.smallcaps}',
    'notes': `a[^1] [b[^2]]{.smallcaps} [c]{.smallcaps}[^3] d^[Note ${SC}.]\n\n[^1]: First ${SPANS}\n\n    Second ${SPANS}\n[^2]: x\n    - [y]{.smallcaps}\n[^3]: z`
};

const indent = (text: string, columns: number): string =>
    text.replace(/^(?=.)/gm, ' '.repeat(columns));
const quote = (text: string): string =>
    text.replace(/^.*$/gm, line => `> ${line}`.trimEnd());

const BLOCKS: Record<string, string> = {
    'headings': `# ${SPANS}\n\n## [t]{.smallcaps}\n\n[Setext]{.smallcaps} x\n===\n\n### ${SC}`,
    'code blocks': `\`\`\`\n${SC}\n\`\`\`\n\n~~~ markdown\n${SC}\n~~~\n\ntext\n\n    ${SC}\n\n${SC}`,
    'math blocks': `$$\n${SC}\n$$\n\n${SPANS}\n\n$$\n\\text{${SC}}\n$$\n\nz`,
    'lists': `- ${SPANS}\n- [x]{.smallcaps}\n    1. ${SPANS}\n    2. y\n\n1. [one\n   two]{.smallcaps}\n2. z`,
    'loose lists': `- ${SPANS}\n\n  Then ${SPANS}\n\n- [x]{.smallcaps}`,
    'code in lists': `- a\n\n  \`\`\`\n  ${SC}\n  \`\`\`\n\n  ${SC}\n- b`,
    'task lists': `- [ ] ${SPANS}\n- [x] [y]{.smallcaps}`,
    'quotes': `${quote(`${SPANS}\n[b\nc]{.smallcaps}\n\n- ${SC}\n\n> ${SPANS}`)}\n\nz`,
    'lazy quotes': `> a [b\nc]{.smallcaps} d\n\nz`,
    'fenced divs': `::: note\n${SC}\n\n- ${SC}\n:::\n\n:::: {.note title="${SC}"}\n\n::: {.note}\n${SC}\n:::\n\na ${SC} \\${SC} \`${SC}\`\n::::\n\nz`,
    'definition lists': `[Term]{.smallcaps} x\n:   ${SPANS}\n:   [b\n    c]{.smallcaps}\n\nOther ${SPANS}\n:   y`,
    'only spans in definitions': `${SC} ${SC}\n:   ${SC} ${SC} *a* **b**\n:   ${SC}\n    ${SC}\n\n    - ${SC} ${SC}`,
    'pipe tables': '| A [x]{.smallcaps} | B |\n|---|---|\n| [a]{.smallcaps} `[b]{.smallcaps}` | \\[c]{.smallcaps} |\n\n: Caption [d]{.smallcaps}\n\nz',
    'grid tables': '+---------------------+---+\n| - [a]{.smallcaps}   | b |\n|                     |   |\n|     [c]{.smallcaps} | d |\n+---------------------+---+\n\nz',
    'notes with other blocks': `a[^1]\n\n[^1]: b ${SC}\n\n    \`\`\`\n    ${SC}\n    \`\`\`\n\n    > ${SPANS}\n\nz ${SC}`,
    'HTML blocks': `<div>[a]{.smallcaps} b</div>\n\n<div>\n\n${SC}\n\n</div>\n\n<pre>${SC}</pre>\n\nz`,
    'the same text in several places': `\`${SC}\` ${SC}\n\n- \\${SC}\n- ${SC}\n\n> ${SC}\n> \`${SC}\``
};

/**
 * These blocks end up behind their fenced div, whatever text they have: code and quotes
 * always, and lists if there is math anywhere in the note. Only their text is compared.
 */
const MISPLACED_BLOCKS: Record<string, string> = {
    'code in fenced divs': `::: note\n\n\`\`\`\n${SC}\n\`\`\`\n\n${SC}\n:::\n\nz`,
    'lists in fenced divs, with math': `::: note\n${SPANS}\n\n- ${SPANS}\n:::\n\nz`,
    'quotes in fenced divs': `::: note\na\n\n> ${SPANS}\n\n:::\n\nz`
};

const HTML = '<span class="ul">Under</span>';
/** An HTML span in other text, next to forms which Pandoc keeps as they are. */
const HTML_SPANS = `a ${HTML} b <span class="underline">c *d* \`e\` $f$</span> \`${HTML}\` <u>g</u>`;

const HTML_DOCUMENTS: Record<string, string> = {
    'attributes': '<span class="underline" id="i">a</span> <span class="x ul y" title="t" data-k="v">b</span> ' +
        '<span class="underline smallcaps">c</span> <span class="mark ul">d</span> <span class="ul" style="color:red">e</span> ' +
        '<span class="smallcaps x">f</span> <span style="font-variant: small-caps">g</span>',
    'other elements': '<span class="Underline">a</span> <span style="color:red">b</span> <u>c *d*</u> <u class="x">e</u>',
    'nested spans': `<span class="ul">a ${HTML} c</span> <span class="ul">a [b]{.ul}</span> [c ${HTML}]{.underline}`,
    'inline syntax': `**${HTML}** *a ${HTML}* ~~${HTML}~~ [l ${HTML}](u) <b>${HTML}</b> <span class="ul">x^2^ a -- b</span>`,
    'line breaks': '<span class="underline">a\nb</span> c <span class="ul"></span> d',
    'adjacent spans': `${HTML}${HTML} ${HTML}[a]{.ul} [b]{.ul}${HTML} [[c]{.ul}]{.ul}<span class="ul">[d]{.ul}</span> <u>e</u><u>f</u>`,
    'headings': `# ${HTML_SPANS}\n\n## ${HTML}`,
    'code blocks': `\`\`\`\n${HTML}\n\`\`\`\n\n    ${HTML}\n\n${HTML}`,
    'math blocks': `$$\nx\n$$\n\n${HTML_SPANS}`,
    'lists': `- ${HTML_SPANS}\n- ${HTML}\n    1. ${HTML_SPANS}\n\n1. ${HTML}\n\n   Then ${HTML}\n\n- [ ] ${HTML}`,
    'extended lists': `#. a ${HTML}\n#. ${HTML_SPANS}\n\nA.  ${HTML}\nB.  ${HTML_SPANS}`,
    'quotes': `${quote(`${HTML_SPANS}\n\n- ${HTML}\n\n> ${HTML_SPANS}`)}\n\nz`,
    'fenced divs': `::: note\n${HTML_SPANS}\n\n[a]{.ul}${HTML}\n:::\n\nz`,
    'lists in fenced divs': `::: note\n${HTML}\n\n- a ${HTML}\n- [a]{.ul}${HTML}\n:::\n\nz`,
    'definition lists': `${HTML}\n:   ${HTML_SPANS}\n:   [b]{.ul}${HTML}\n\n    - ${HTML}\n\n        code ${HTML}\n\nOther ${HTML}\n:   y`,
    'pipe tables': `| A ${HTML} | B |\n|---|---|\n| ${HTML} | [a]{.ul}${HTML} \`${HTML}\` |\n\n: Caption ${HTML}\n\nz`,
    'grid tables': '+-----------------------------+---+\n| - <span class="ul">a</span> | b |\n' +
        '+-----------------------------+---+\n\nz',
    'notes': `a[^1] b^[n ${HTML}]\n\n[^1]: First ${HTML_SPANS}\n\n    \`\`\`\n    ${HTML}\n    \`\`\`\n\n    > Second ${HTML}`,
    'HTML blocks': `<div>${HTML} b</div>\n\n<div>\n\n${HTML}\n\n</div>\n\n<pre>${HTML}</pre>\n\n<table><tr><td>${HTML}</td></tr></table>\n\nz`
};

const EDITS: Record<string, string[]> = {
    'a span': ['a\n\n[b]{.smallcaps}\n\nc', 'a\n\n[b2]{.smallcaps}\n\nc', 'a\n\nb\n\nc', 'a\n\n[b]{.smallcaps}\n\nc'],
    'attributes': ['a\n\n[b]{.smallcaps}', 'a\n\n[b]{.smallcaps #i}', 'a\n\n[b]{.ul}'],
    'underlined text': ['[a]{.ul}[b]{.ul}', '[a]{.ul} [b]{.ul}', '<span class="ul">a</span>[b]{.ul}', 'a[b]{.ul}'],
    'text before a span': ['[b]{.smallcaps}\n\n`[c]{.smallcaps}`', 'a\n\n[b]{.smallcaps}\n\n[c]{.smallcaps}']
};

function createCases(documents: Record<string, string | string[]>): ReadingModeCase[] {
    return Object.entries(documents).map(([name, steps]) => ({ name, steps: [steps].flat() }));
}

/** The same documents with underlined text, which Pandoc joins and writes as `<u>`. */
function underline(documents: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(documents).map(([name, markdown]) =>
        [name, markdown.replace(/\bsmallcaps\b/g, 'underline')]));
}

function getInlineContent(blocks: string[]): string[] {
    return blocks.map(block => block.slice(block.indexOf(': ') + 2)).sort();
}

async function expectPandocStructure(
    cases: ReadingModeCase[],
    select: (blocks: string[]) => string[] = blocks => blocks
): Promise<void> {
    const rendered = await renderInReadingMode(cases, describeBlocks);
    const expected = await renderWithPandoc(cases.flatMap(({ steps }) => steps), describeBlocks);
    const names = cases.flatMap(({ name, steps }) => steps.map((_, index) => `${name}, version ${index + 1}`));
    const actual = rendered.flatMap(({ steps }) => steps);

    expect(names.map((name, index) => ({ name, blocks: select(actual[index]) })))
        .toEqual(names.map((name, index) => ({ name, blocks: select(expected[index]) })));
    expect(rendered.map(({ rerendered }) => rerendered))
        .toEqual(rendered.map(({ steps }) => steps[steps.length - 1]));
    expect(rendered.flatMap(({ errors }) => errors)).toEqual([]);
}

const styled = (content: string): string => `<span class="smallcaps">${content}</span>`;

describe('Text styles in Reading mode', () => {
    before(async () => {
        await browser.reloadObsidian({ vault: './tests/e2e/vaults/test-vault' });
    });

    it('match the DOM of the installed Pandoc with other inline syntax', () =>
        expectPandocStructure(createCases(INLINE)));

    it('match the DOM of the installed Pandoc in other blocks', async () => {
        await expectPandocStructure(createCases(BLOCKS));
        await expectPandocStructure(createCases(MISPLACED_BLOCKS), getInlineContent);
    });

    it('match the DOM of the installed Pandoc for underlined text', () =>
        expectPandocStructure(createCases(underline(INLINE))));

    it('match the DOM of the installed Pandoc for underlined text in other blocks', async () => {
        await expectPandocStructure(createCases(underline(BLOCKS)));
        await expectPandocStructure(createCases(underline(MISPLACED_BLOCKS)), getInlineContent);
    });

    it('match the DOM of the installed Pandoc for HTML spans', () =>
        expectPandocStructure(createCases(HTML_DOCUMENTS)));

    it('match the DOM of the installed Pandoc after edits', () =>
        expectPandocStructure(createCases(EDITS)));

    it('appear in the syntax of Obsidian and this plugin', async () => {
        const documents: Record<string, [markdown: string, expected: string[]]> = {
            'a callout': [
                `> [!note] A ${SC}\n> b ${SC} \\${SC}\n> - ${SC}`,
                [`: A ${styled('Small caps')}`, `: b ${styled('Small caps')} ${SC}`, `ul li: ${styled('Small caps')}`]
            ],
            'wikilinks': [
                '[[Page]]{.smallcaps} [[Page|x]]{.smallcaps} [a [[Page]]]{.smallcaps}',
                [`: ${styled('<a>Page</a>')} ${styled('<a>x</a>')} ${styled('a <a>Page</a>')}`]
            ],
            'custom labels': [
                `{::P} a ${SC}\n{::Q} [b {::P}]{.smallcaps}`,
                [`: <strong>(P)</strong> a ${styled('Small caps')}`, `: <strong>(Q)</strong> ${styled('b (P)')}`]
            ],
            'example lists': [
                `(@x) a ${SC}\n\nSee [b (@x)]{.smallcaps}`,
                [`ol li: a ${styled('Small caps')}`, `: See ${styled('b (1)')}`]
            ],
            'references to fenced divs': [
                '::: {.theorem #thm}\n[a]{.smallcaps}\n:::\n\nSee [b @thm]{.smallcaps}',
                [`div: ${styled('a')}`, `: See ${styled('b Theorem')}`]
            ],
            'highlights and tags': [
                '==[a]{.smallcaps}== [==b== #tag %%c%%]{.smallcaps}',
                [`: <mark>${styled('a')}</mark> ${styled('<mark>b</mark> <a>#tag</a>')}`]
            ]
        };
        const rendered = await renderInReadingMode(Object.entries(documents)
            .map(([name, [markdown]]) => ({ name, steps: [markdown] })), describeBlocks);
        const actual = Object.keys(documents).map((name, index) =>
            [name, rendered[index].steps[0].map(block => block
                // References of this plugin have attributes for their targets.
                .replace(/<span (?!class)[^>]*>([^<]*)<\/span>/g, '$1')
                .replace(/ <\/span>/g, '</span>'))]);

        expect(actual).toEqual(Object.entries(documents).map(([name, [, expected]]) => [name, expected]));
    });

    it('follow the settings', async () => {
        const text = 'a [b]{.smallcaps} [c]{.underline .smallcaps}\n\nTerm [d]{.smallcaps}\n:   e [f]{.smallcaps}';
        const [disabled, only] = await renderInReadingMode([
            { name: 'disabled', steps: [text], settings: { enableSmallCaps: false, enableUnderline: false } },
            { name: 'only small caps', steps: [text], settings: { enableUnderline: false } }
        ], describeBlocks);

        expect(disabled.steps[0].join('\n')).not.toMatch(/<span|<u>/);
        expect(only.steps[0]).toEqual([
            `: a ${styled('b')} ${styled('c')}`, `dl dt: Term ${styled('d')}`, `dl dd: e ${styled('f')}`
        ]);
    });

    it('appear in embeds, printed notes, and page previews', async () => {
        const target = `# One\n\n\\${SC}\n\n# Two [t]{.smallcaps}\n\n${SC} \\${SC} \`${SC}\``;
        const host = '[[styles-target#Two t]]\n\n![[styles-target]]';
        const result = await browser.executeObsidian(async (
            { app: typedApp, obsidian: { MarkdownRenderer } },
            targetText: string,
            hostText: string
        ) => {
            const app = typedApp as any;
            const pause = (duration: number) => new Promise(resolve => setTimeout(resolve, duration));
            await app.vault.create('styles-target.md', targetText);
            const file = await app.vault.create('styles-host.md', hostText);
            await pause(700);
            const leaf = app.workspace.getLeaf();
            await leaf.openFile(file);
            await leaf.setViewState({ type: 'markdown', state: { file: file.path, mode: 'preview' } });
            await pause(700);
            const getTexts = (root: Element): Array<string | undefined> =>
                Array.from(root.querySelectorAll('h1, p')).map(element => element.textContent ?? '');
            const embed = leaf.view.previewMode.renderer.sizerEl.querySelector('.internal-embed') as HTMLElement;
            const smallCaps = embed.querySelector('p .smallcaps') as HTMLElement;

            const link = leaf.view.previewMode.renderer.sizerEl.querySelector('a.internal-link') as HTMLElement;
            const { x, y } = link.getBoundingClientRect();
            app.workspace.trigger('hover-link', {
                event: new MouseEvent('mouseover', { clientX: x + 3, clientY: y + 3, ctrlKey: true }),
                source: 'preview',
                hoverParent: leaf.view,
                targetEl: link,
                linktext: 'styles-target',
                sourcePath: file.path
            });
            await pause(1500);
            const popover = document.querySelector('.hover-popover');
            const previewed = popover ? getTexts(popover) : [];
            popover?.remove();

            const print = document.body.createDiv({ cls: 'print' });
            const printed = print.createDiv({ cls: 'markdown-preview-view markdown-rendered' });
            const plugin = app.plugins.plugins['pandoc-extended-markdown'];
            await MarkdownRenderer.render(app, targetText, printed, 'styles-target.md', plugin);
            const printedTexts = getTexts(printed);
            print.remove();
            return {
                embedded: getTexts(embed.querySelector('.markdown-preview-view') as Element),
                variant: getComputedStyle(smallCaps).fontVariantCaps,
                printed: printedTexts,
                previewed
            };
        }, target, host);
        const texts = ['One', SC, 'Two t', `Small caps ${SC} ${SC}`];

        expect(result).toEqual({ embedded: texts, variant: 'small-caps', printed: texts, previewed: texts });
    });

    it('appear in notes with thousands of nested brackets, or of spans in a paragraph', async () => {
        const nested = `a ${SC}\n\n${'['.repeat(5000)}b${']'.repeat(5000)} ${SC}\n\nc ${SC}`;
        const spans = Array.from({ length: 2000 }, (_, index) => `line ${index} ${SC}`).join('\n');
        const rendered = await renderInReadingMode([
            { name: 'nested', steps: [nested] },
            { name: 'spans', steps: [spans] }
        ], root => [`${root.querySelectorAll('.smallcaps').length} of ${root.querySelectorAll('p').length}`]);

        expect(rendered.map(({ steps, errors }) => ({ shown: steps[0], errors }))).toEqual([
            { shown: ['3 of 3'], errors: [] },
            { shown: ['2000 of 1'], errors: [] }
        ]);
    });
});
