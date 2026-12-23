import { execFileSync } from 'child_process';

import { renderInlineTextStyles } from '../../../src/shared/textStyles/textStyleMarkup';
import { TEXT_STYLES } from '../../../src/shared/textStyles/textStyles';
import { describeHtmlStyledText, describeStyledText } from '../../fixtures/textStyles';

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { timeout: 3000, killSignal: 'SIGKILL' });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return false;
        }
        throw error;
    }
}

function convertWithPandoc(markdown: string): string {
    return execFileSync('pandoc', ['-f', 'markdown', '-t', 'html', '--wrap=preserve', '--mathjax'], {
        input: `${markdown}\n`,
        encoding: 'utf8',
        timeout: 8000,
        killSignal: 'SIGKILL'
    });
}

const ATTRIBUTES = [
    '[a]{.underline}', '[a]{.ul}', '[a]{class=underline}', '[a]{class="x ul"}',
    '[a]{#id .big .underline key="v w"}', '[a]{ .underline }', '[a]{.underline\n.x}',
    '[a]{.underline title="}"}', '[a]{.underline -}', '[a]{.underline k=}', '[a]{.Underline}',
    '[a]{.under_line}', '[a]{.ul-x}', '[a]{.underline.foo}', '[a]{underline}', '[a]{=underline}',
    '[a]{.underline foo}', '[a]{.underline,.foo}', '[a]{CLASS=ul}', '[a] {.underline}',
    '[a]\n{.underline}', '[]{.underline} b', '[ a ]{.underline}'
];

const BRACKETS = [
    '[a [b] c]{.underline}', '[a [b]{.ul} c]{.underline}',
    '[a ] b]{.underline}', '[a [ b]{.underline}', '[a \\] b]{.underline}', '\\[a]{.underline}',
    '\\\\[a]{.underline}', '[a]\\{.underline}', '[a\\]{.underline}', '\\![a]{.underline}',
    '![a]{.underline}', '![x [a]{.underline} y]', '![[a]]{.underline}', '[a][b]{.underline}',
    '[a] [b]{.underline}', '[a][x [y]{.underline}]', '[a](u)[b]{.underline}', '[a]{.x}[b]{.ul}',
    '[a [b]{.underline} c](u)', '[a](u "[b]{.ul}")', '[a](<[b]{.ul}>)', '[a]{.underline}(u)',
    '[ref]{.underline}\n\n[ref]: https://example.com', '[a\nb]{.underline}', '[a\n\nb]{.underline}',
    'a [b\nc]{.underline} d', '*a [b*]{.underline} c', '**a [b]{.underline} c**',
    '~~a [b]{.ul}~~', '[a *b]{.underline} c*'
];

const OPAQUE_INLINES = [
    '`[a]{.underline}`', '[`]{.underline}` b]{.underline}', '``[a]`{.underline}`` b',
    '$[a]{.underline}$', '[a $]$ b]{.underline}', '$$[a]{.underline}$$', '[a $x$ b]{.underline}',
    '\\([a]{.underline}\\)', '<!-- [a]{.underline} -->', 'a <b title="[a]{.ul}">c</b>',
    'a <span>[b]{.underline}</span>', 'a <code>[b]{.underline}</code>',
    'a \\foo{[b]{.underline}}', 'a \\foo[b]{.underline}', 'a \\foo{x}[b]{.underline}',
    'a \\LaTeX[b]{.underline}', 'a \\large [b]{.underline}', 'a \\cite[b]{.underline}',
    '\\foo{x}[a]{.underline}', '[a](https://x.y/[b]{.ul})', '<https://x.y/[b]{.ul}>'
];

const REFERENCES = [
    '[@foo]{.underline}', '[@foo [a]{.underline}]', '[see [a]{.underline} @foo]',
    '[a; @foo [b]{.underline}]', '[^1]{.underline}\n\n[^1]: note', '[^1][b]{.underline}\n\n[^1]: note',
    'x^[note [a]{.underline}]', 'x^[a]{.underline}^', 'H~[b]{.underline}~O',
    '(@) [a]{.underline}'
];

const BLOCKS = [
    '# Heading [a]{.underline}', 'Heading [a]{.underline}\n===', '# Heading [a]{.underline} {.x}',
    '> quote [a]{.underline}', '> quote [a\n> b]{.underline}', '> quote [a\nb]{.underline}',
    '> > deep [a]{.underline}\n> > and [b]{.ul}', '- item [a]{.underline}',
    '- item\n\n    [a]{.underline}\n\n- [b]{.ul}', '1. one\n    - [a]{.underline}',
    '- [ ] task [a]{.underline}', '- [ ]{.underline}', '- a [b\n- c]{.underline}',
    '    [a]{.underline}', '- item\n\n        [a]{.underline}', '\t[a]{.underline}',
    '```\n[a]{.underline}\n```', '~~~ {.x}\n[a]{.underline}\n~~~', '> ```\n> [a]{.underline}\n> ```',
    '- item\n\n    ```\n    [a]{.underline}\n    ```', '$$\n[a]{.underline}\n$$',
    '\\begin{equation}\n[a]{.underline}\n\\end{equation}', '<pre>\n[a]{.underline}\n</pre>',
    '::: {.x}\n[a]{.underline}\n:::', ':::: x\n::: y\n> [a]{.underline}\n:::\n::::',
    '::: x\n```\n[a]{.underline}\n```\n:::', '::: x\n- [a]{.underline}\n:::',
    'x[^1]\n\n[^1]: note [a]{.underline}', 'x[^1]\n\n[^1]: note\n\n    more [a]{.underline}',
    'x[^1]\n\n[^1]: note\n\n        code [a]{.underline}',
    'x[^1]\n\n[^1]: > quote\n    > [a]{.underline}',
    'Term [a]{.underline}\n:   body [b]{.underline}\n\n    more [c]{.ul}',
    'Term\n\n:   - item [a]{.underline}', '| line [a]{.underline}\n| line [b\n  c]{.ul}',
    '| line [a\n| b]{.underline}', '---\ntitle: "[a]{.underline}"\n---\n\n[b]{.underline}',
    'a [b  \nc]{.underline}'
];

const UNDERLINES = [...ATTRIBUTES, ...BRACKETS, ...OPAQUE_INLINES, ...REFERENCES, ...BLOCKS];

/** Small caps have one class, so nested spans which had two classes both get it. */
const SMALL_CAPS = UNDERLINES.map(markdown => markdown
    .replace(/\bunderline\b|\bul\b/g, 'smallcaps')
    .replace(/\bUnderline\b/g, 'Smallcaps'));

const SMALL_CAPS_STYLES = [
    '[a]{style="font-variant:small-caps"}', '[a]{style="font-variant: small-caps;"}',
    '[a]{style="Font-Variant : Small-Caps ; "}', '[a]{style=font-variant:small-caps}',
    '[a]{style=\'font-variant:small-caps\' .x #i}', '[a]{style="font-variant:\nsmall-caps"}',
    '[a]{style="font-variant:small\\-caps"}', '[a]{style="font-variant:\tsmall-caps"}',
    '[a]{style="font-variant:small-caps;color:red"}', '[a]{style="font-variant:all-small-caps"}',
    '[a]{style="font-variant-caps:small-caps"}', '[a]{style="font-variant:\u00a0small-caps"}',
    '[a]{style=" font-variant:small-caps"}', '[a]{STYLE="font-variant:small-caps"}',
    '[a]{style="x" style="font-variant:small-caps"}', '[a]{style="font-variant:small-caps" style="x"}',
    '[a]{.small-caps}', '[a]{.sc}', '[a]{.constructor}'
];

const COMBINED_STYLES = [
    '[a]{.underline .smallcaps}', '[a]{.smallcaps .ul}', '[a]{class="ul smallcaps underline"}',
    '[a]{.smallcaps .smallcaps}', '[a]{.underline style="font-variant:small-caps"}',
    '[a]{.smallcaps style="font-variant:small-caps"}', '[a [b]{.ul} c]{.smallcaps}',
    '[a [b]{.smallcaps} c]{.underline}', '[[a]{.smallcaps}]{.ul}', '[a]{.ul}[b]{.smallcaps}',
    '> - [a [b\n>   c]{.ul} d]{.smallcaps}', '[a `[b]{.ul}` $[c]{.ul}$ d]{.smallcaps}',
    '[a^[note [b]{.ul}] c]{.smallcaps}'
];

const NOTES_IN_STYLES = [
    '[a ^[note $x$ [l](u)] c]{.smallcaps}', '[a [^1] c]{.smallcaps}\n\n[^1]: note [b]{.smallcaps}',
    '[a ^[b]{.ul}^ c]{.smallcaps}', '[a^[b]{.ul} c]{.smallcaps}', '[a^[b](u) c]{.smallcaps}',
    '[a^[b][d] c]{.smallcaps}', '[a^[b]{ c]{.smallcaps}', '[a^[b] {.ul} c]{.smallcaps}',
    '[a `^[b]` c]{.smallcaps}', '[a \\^[b] c]{.smallcaps}', '[a^[b [d]{.smallcaps}] c]{.smallcaps}'
];

const ATTRIBUTE_VALUES = [
    '[a]{.smallcaps k=""}', '[a]{.smallcaps k=" x"}', '[a]{.smallcaps k=\' x\'}',
    '[a]{.smallcaps k=" "}', '[a]{.smallcaps k="x "}', '[a]{.smallcaps k="\nx"}',
    '[a]{.smallcaps k="\\ x"}', '[a]{.smallcaps k=" }"}'
];

const OTHER_ATTRIBUTES = [
    '#i', '.x', '.x .y', '.x .x', '#i #j', 'id=i', '#i .x .y k="v w" title="t"', 'k=v k=w', 'k="<&\\"\'>"',
    'style="color:red"', '-', 'width=1', 'data-x=1', 'lang=en', 'role=note', 'href=u', 'k:l=1',
    '.mark', '.kbd #i .x', '.x .dfn .y .z', '.mark .x .kbd .y', '.kbd .kbd k=v', '.underline .x'
].map(attributes => `[a]{${attributes} .smallcaps}`);

/** The elements of the only paragraph, without the classes of this plugin. */
function normalizeHtml(html: string): string {
    const container = document.createElement('div');
    container.innerHTML = html;
    const paragraph = container.querySelector('p') ?? container;
    paragraph.querySelectorAll('*').forEach(element => {
        const classes = Array.from(element.classList).filter(name => !name.startsWith('pem-'));
        const attributes = Array.from(element.attributes).filter(({ name }) => name !== 'class')
            .map(({ name, value }): [string, string] => [name, value])
            .sort(([left], [right]) => left < right ? -1 : 1);
        Array.from(element.attributes).forEach(({ name }) => element.removeAttribute(name));
        attributes.forEach(([name, value]) => element.setAttribute(name, value));
        if (classes.length > 0) {
            element.setAttribute('class', classes.join(' '));
        }
    });
    return paragraph.innerHTML;
}

// Pandoc is an optional development oracle, never a runtime dependency.
const oracleDescribe = hasPandoc() ? describe : describe.skip;

oracleDescribe('styled text against installed Pandoc', () => {
    it.each([
        ...UNDERLINES, ...SMALL_CAPS, ...SMALL_CAPS_STYLES, ...COMBINED_STYLES,
        ...NOTES_IN_STYLES, ...ATTRIBUTE_VALUES
    ])('reads %j', markdown => {
        expect(describeStyledText(markdown).sort())
            .toEqual(describeHtmlStyledText(convertWithPandoc(markdown)).sort());
    });

    it.each([...OTHER_ATTRIBUTES, ...COMBINED_STYLES.filter(markdown => !/[>^`]/.test(markdown))])(
        'creates the elements of %j', markdown => {
            expect(normalizeHtml(renderInlineTextStyles(markdown, TEXT_STYLES)))
                .toBe(normalizeHtml(convertWithPandoc(markdown)));
        }
    );

    it('nests the styles of a span in the order of Pandoc', () => {
        const markdown = '[a]{.ul style="font-variant:small-caps"} [b]{.smallcaps .underline}';
        expect(describeStyledText(markdown))
            .toEqual(describeHtmlStyledText(convertWithPandoc(markdown)));
    });
});
