import { execFileSync } from 'child_process';

import { describeHtmlUnderlines, describeUnderlines } from '../../fixtures/underlines';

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

// Pandoc is an optional development oracle, never a runtime dependency.
const oracleDescribe = hasPandoc() ? describe : describe.skip;

oracleDescribe('underlined text against installed Pandoc', () => {
    it.each([...ATTRIBUTES, ...BRACKETS, ...OPAQUE_INLINES, ...REFERENCES, ...BLOCKS])(
        'reads %j',
        markdown => {
            expect(describeUnderlines(markdown).sort())
                .toEqual(describeHtmlUnderlines(convertWithPandoc(markdown)).sort());
        }
    );
});
