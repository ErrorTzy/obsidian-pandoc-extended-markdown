import { spawnSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import { describeWithPandoc } from './tools';

const filterPath = resolve(__dirname, '../../../lua_filter/FencedDivExtendedSyntax.lua');
const CITED_DIVS = '::: {.theorem #thm title="Theorem &"}\nA\n:::\n\n::: {.lemma #lem title="Lemma &"}\nB\n:::';

interface PandocBlock {
    t: string;
    c?: unknown;
}

interface PandocInline {
    t: string;
    c?: unknown;
}

function runPandoc(
    markdown: string,
    args: string[] = ['-t', 'json']
): { status: number | null; stdout: string; stderr: string } {
    const result = spawnSync(
        'pandoc',
        ['-f', 'markdown', ...args, `--lua-filter=${filterPath}`],
        {
            input: markdown,
            encoding: 'utf8'
        }
    );

    return {
        status: result.status,
        stdout: result.stdout,
        stderr: result.stderr
    };
}

function renderBlocks(markdown: string): PandocBlock[] {
    const result = runPandoc(markdown);
    expect(result.status).toBe(0);
    return JSON.parse(result.stdout).blocks;
}

function inlineText(inlines: PandocInline[]): string {
    return inlines.map(inline => {
        if (inline.t === 'Str') return String(inline.c);
        if (inline.t === 'Space') return ' ';
        if (inline.t === 'SoftBreak' || inline.t === 'LineBreak') return '\n';
        return '';
    }).join('');
}

function divContent(block: PandocBlock): PandocBlock[] {
    return (block.c as [unknown, PandocBlock[]])[1];
}

function divAttr(block: PandocBlock): unknown {
    return (block.c as [unknown, PandocBlock[]])[0];
}

function renderFormat(markdown: string, format: string, extraArgs: string[] = []): string {
    const result = runPandoc(markdown, ['-t', format, ...extraArgs]);
    expect(result.status).toBe(0);
    return result.stdout;
}

// Exercise the real Lua filter, not the Jest .lua import mock.
describeWithPandoc('FencedDivExtendedSyntax.lua', () => {
    it('converts readable shorthand to a native Pandoc Div', () => {
        const blocks = renderBlocks([
            '::: Theorem #thm data=1',
            '',
            'content',
            '',
            ':::'
        ].join('\n'));

        expect(blocks[0].t).toBe('Div');
        expect((blocks[0].c as unknown[])[0]).toEqual([
            'thm',
            ['Theorem', 'pem-fenced-div'],
            [['data', '1'], ['title', 'Theorem']]
        ]);
    });

    it('preserves multi-block content inside readable shorthand Divs', () => {
        const blocks = renderBlocks([
            '::: Theorem #thm',
            '',
            'First paragraph.',
            '',
            '- one',
            '- two',
            '',
            'Second paragraph.',
            '',
            ':::'
        ].join('\n'));
        const content = divContent(blocks[0]);

        expect(content.slice(1).map(block => block.t)).toEqual(['Para', 'BulletList', 'Para']);
    });

    it('converts nested readable shorthand Divs', () => {
        const blocks = renderBlocks([
            '::: Outer #outer',
            '',
            'outer content',
            '',
            '::: Inner #inner',
            '',
            'inner content',
            '',
            ':::',
            '',
            ':::'
        ].join('\n'));
        const outerContent = divContent(blocks[0]);
        const inner = outerContent.find(block => {
            if (block.t !== 'Div') return false;
            const attr = divAttr(block) as [string, string[], Array<[string, string]>];
            return attr[0] === 'inner';
        });

        expect(divAttr(blocks[0])).toEqual([
            'outer',
            ['Outer', 'pem-fenced-div'],
            [['title', 'Outer']]
        ]);
        expect(inner?.t).toBe('Div');
        expect(inner ? divAttr(inner) : undefined).toEqual([
            'inner',
            ['Inner', 'pem-fenced-div'],
            [['title', 'Inner']]
        ]);
    });

    it('closes open readable shorthand at the end of its container with a warning, like Pandoc', () => {
        const result = runPandoc([
            '::: Theorem #thm',
            '',
            'content'
        ].join('\n'));
        const blocks = JSON.parse(result.stdout).blocks as PandocBlock[];

        expect(result.status).toBe(0);
        expect(result.stderr).toContain('unclosed readable fenced div');
        expect(blocks.map(block => block.t)).toEqual(['Div']);
        expect(divContent(blocks[0]).map(block => block.t)).toEqual(['Div', 'Para']);
    });

    /** Gets the structure of a note as nested names, where a div has its first class. */
    function outline(markdown: string): string {
        const describe = (blocks: PandocBlock[]): string => blocks.map(block => {
            switch (block.t) {
                case 'Div': {
                    const [, classes] = divAttr(block) as [string, string[]];
                    return classes[0] === 'pem-fenced-div-title' ? '' : `${classes[0]}(${describe(divContent(block))})`;
                }
                case 'BulletList':
                    return `ul(${(block.c as PandocBlock[][]).map(describe).join('|')})`;
                case 'BlockQuote':
                    return `quote(${describe(block.c as PandocBlock[])})`;
                case 'DefinitionList':
                    return `dl(${(block.c as [PandocInline[], PandocBlock[][]][])
                        .map(([, definitions]) => definitions.map(describe).join('|')).join('|')})`;
                default:
                    return inlineText(block.c as PandocInline[]).replace(/\n/g, '/');
            }
        }).filter(Boolean).join(' ');
        return describe(renderBlocks(markdown));
    }

    it.each([
        ['after text', '::: a b\n\nx\ny\n:::\n\nend', 'a(x/y) end'],
        ['before text', '::: a b\nx\n\ny\n:::\nend', 'a(x y) end'],
        ['of two divs', '::: a b\n\n::: c d\n\nx\n:::\n:::\nend', 'a(c(x)) end'],
        ['after a list', '::: a b\n\n- x\n:::\nend', 'a(ul(x)) end'],
        ['after a nested list', '::: a b\n\n- - x\n:::\nend', 'a(ul(ul(x))) end'],
        ['after a quote', '::: a b\n\n> x\n:::\n:::', 'a(quote(x)) :::'],
        ['after a definition', '::: a b\n\nT\n\n:   x\n:::\nend', 'a(dl(x)) end'],
        ['in an item', '- ::: a b\n  x\n  :::\n- y', 'ul(a(x)|y)'],
        ['of a native div around', '::: {.n}\n\n::: a b\nx\n:::\ny\n:::\nend', 'n(a(x) y) end'],
        ['of a native div inside', '::: a b\n::: {.n title="x y"}\nx\n:::\n:::\n::: c\ny\n:::', 'a(n(x)) c(y)'],
        ['without a div', 'x\n:::\n\n- x\n:::', 'x/::: ul(x/:::)']
    ])('closes a div at a fence %s', (_name, markdown, expected) => {
        expect(outline(markdown)).toBe(expected);
    });

    it.each(['', '\n\nText\n:::'])('keeps the kind of text in divs of Pandoc (rest: %j)', rest => {
        const [div] = renderBlocks(`<div class="x">text</div>${rest}`);

        expect(divContent(div).map(block => block.t)).toEqual(['Div', 'Plain']);
    });

    it('does not take code for a fence', () => {
        expect(renderBlocks('::: a b\n\n`:::`\n\nx\n\n:::')).toHaveLength(1);
    });

    it('shows titles in footnotes', () => {
        const html = renderFormat(
            'x[^1] @k\n\n[^1]: ::: a #k title="N &"\n\n    y\n    :::\n\n::: {.a title="N &"}\n:::', 'html'
        );

        expect(html).toContain('</a> N 2</p>');
        expect(html).toContain('<strong>N 2</strong>');
    });

    it('replaces native fenced div citations with independently numbered reference text', () => {
        const blocks = renderBlocks([
            '::: {.proposition #prop:a title="Proposition &"}',
            'A proposition.',
            ':::',
            '',
            '::: {.remark #rem:a title="Remark &"}',
            'A remark.',
            ':::',
            '',
            '::: {.proposition #prop:b title="Proposition &"}',
            'Another proposition.',
            ':::',
            '',
            'See @prop:a, @rem:a, and @prop:b.'
        ].join('\n'));
        const firstDivContent = divContent(blocks[0]);
        const lastPara = blocks[blocks.length - 1];

        expect(JSON.stringify(firstDivContent[0])).toContain('pem-fenced-div-title');
        expect(JSON.stringify(firstDivContent[0])).toContain('Proposition 1');
        expect(inlineText(lastPara.c as PandocInline[])).toBe(
            'See Proposition 1, Remark 1, and Proposition 2.'
        );
    });

    it('uses title attributes before class and uses Div for id-only references', () => {
        const blocks = renderBlocks([
            '::: {.logic-block #prem:a title="Premise &"}',
            'A premise.',
            ':::',
            '',
            '::: {#misc:a}',
            'Misc content.',
            ':::',
            '',
            'See @prem:a and @misc:a.'
        ].join('\n'));
        const premiseContent = divContent(blocks[0]);
        const miscContent = divContent(blocks[1]);
        const lastPara = blocks[blocks.length - 1];

        expect(JSON.stringify(premiseContent[0])).toContain('Premise 1');
        expect(JSON.stringify(miscContent[0])).not.toContain('pem-fenced-div-title');
        expect(inlineText(lastPara.c as PandocInline[])).toBe('See Premise 1 and Div.');
    });

    it('supports hierarchical placeholders and no-num ampersand literals', () => {
        const blocks = renderBlocks([
            '::: {.case #c1 title="Case &"}',
            'First case.',
            ':::',
            '',
            '::: {.case #c1a title="Case &.&"}',
            'First subcase.',
            ':::',
            '',
            '::: {.case #c1b title="Case &.&"}',
            'Second subcase.',
            ':::',
            '',
            '::: {.case #c2 title="Case &"}',
            'Second case.',
            ':::',
            '',
            '::: {.case #c2a title="Case &.&"}',
            'Nested under second case.',
            ':::',
            '',
            '::: {.warning #warn .no-num title="AT&T Warning"}',
            'Literal ampersand.',
            ':::',
            '',
            'See @c1 @c1a @c1b @c2 @c2a @warn.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(inlineText(lastPara.c as PandocInline[])).toBe(
            'See Case 1 Case 1.1 Case 1.2 Case 2 Case 2.1 AT&T Warning.'
        );
    });

    it('resolves readable shorthand references after internal normalization', () => {
        const blocks = renderBlocks([
            '::: Premise #prem:a',
            '',
            'Readable premise.',
            '',
            ':::',
            '',
            'See @prem:a.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(inlineText(lastPara.c as PandocInline[])).toBe('See Premise.');
    });

    it('numbers readable shorthand placeholder classes through synthesized titles', () => {
        const blocks = renderBlocks([
            '::: Case & #c1',
            'Top-level case.',
            ':::',
            '',
            '::: Case &.& #c1a',
            'Nested case.',
            ':::',
            '',
            '::: & Note #n1',
            'Front-numbered note.',
            ':::',
            '',
            '::: Case_&.& #c1b',
            'Embedded placeholder class.',
            ':::',
            '',
            '::: Case & #literal no-num',
            'Numbering disabled.',
            ':::',
            '',
            'See @c1 @c1a @n1 @c1b @literal.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(divAttr(blocks[0])).toEqual([
            'c1',
            ['Case', '&', 'pem-fenced-div'],
            [['title', 'Case &']]
        ]);
        expect(divAttr(blocks[1])).toEqual([
            'c1a',
            ['Case', '&.&', 'pem-fenced-div'],
            [['title', 'Case &.&']]
        ]);
        expect(inlineText(lastPara.c as PandocInline[])).toBe(
            'See Case 1 Case 1.1 1 Note Case 1.2 Case &.'
        );
    });

    it('honors escaped ampersands and only numbers the first placeholder group', () => {
        const blocks = renderBlocks([
            '::: {.case #escaped title="AT\\\\&T-&.&"}',
            'Escaped ampersand.',
            ':::',
            '',
            '::: {.case #first title="&-&"}',
            'First group only.',
            ':::',
            '',
            'See @escaped and @first.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(inlineText(lastPara.c as PandocInline[])).toBe('See AT&T-1.1 and 1-&.');
    });

    it('matches Pandoc block boundaries for readable shorthand inside paragraph text', () => {
        const blocks = renderBlocks([
            'Paragraph before.',
            '::: Theorem #invalid',
            'Still paragraph text.',
            ':::',
            '',
            '::: Theorem #valid',
            'Actual div.',
            ':::',
            '',
            'See @invalid and @valid.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(blocks.map(block => block.t)).toEqual(['Para', 'Div', 'Para']);
        expect(JSON.stringify(lastPara)).toContain('invalid');
        expect(inlineText(lastPara.c as PandocInline[])).toBe('See  and Theorem.');
    });

    it('uses explicit titles from readable braced title shorthand', () => {
        const blocks = renderBlocks([
            '::: {.logic #logic:a} explicit title after attributes &',
            'Readable logic.',
            ':::',
            '',
            '::: explicit title before attributes & {.logic #logic:b}',
            'More readable logic.',
            ':::',
            '',
            'See @logic:a and @logic:b.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(inlineText(lastPara.c as PandocInline[])).toBe(
            'See explicit title after attributes 1 and explicit title before attributes 1.'
        );
    });

    it('renders Div titles only when a title attribute or class is present', () => {
        const blocks = renderBlocks([
            '::: title before attributes & {.theorem}',
            'No-id theorem.',
            ':::',
            '',
            '::: {.theorem} title after attributes &',
            'Another no-id theorem.',
            ':::',
            '',
            '::: classname',
            'Class-only content.',
            ':::',
            '',
            '::: title="titlename"',
            'Title-only content.',
            ':::',
            '',
            '::: {#bare}',
            'Id-only content.',
            ':::',
            '',
            'See @bare.'
        ].join('\n'));
        const rendered = JSON.stringify(blocks);
        const bareDivContent = divContent(blocks[4]);
        const lastPara = blocks[blocks.length - 1];

        expect(rendered).toContain('title before attributes 1');
        expect(rendered).toContain('title after attributes 1');
        expect(rendered).toContain('Classname');
        expect(rendered).toContain('titlename');
        expect(JSON.stringify(bareDivContent[0])).not.toContain('pem-fenced-div-title');
        expect(inlineText(lastPara.c as PandocInline[])).toBe('See Div.');
    });

    it.each([
        ['[see @thm] [@thm, p. 3] [@thm p. 3] [-@thm, x]', 'see Theorem 1 Theorem 1, p. 3 Theorem 1 p. 3 Theorem 1, x'],
        ['[@thm; @lem] [@thm ;@lem ] [see @thm, a; also @{lem} b]', 'Theorem 1; Lemma 1 Theorem 1; Lemma 1 see Theorem 1, a; also Lemma 1 b'],
        ['@thm [p. 3] @thm[ p. 3 ] @thm [, p. 3] @thm [: a]', 'Theorem 1, p. 3 Theorem 1, p. 3 Theorem 1, p. 3 Theorem 1: a'],
        ['@thm [p. 3; @lem] @thm [@lem] @thm [see @lem]', 'Theorem 1, p. 3; Lemma 1 Theorem 1; Lemma 1 Theorem 1; see Lemma 1'],
        ['[(@thm)] [见，@thm，三] @thm [（三）]', '(Theorem 1) 见，Theorem 1，三 Theorem 1（三）'],
        ['[@thm and @lem [a]] [see [@lem] @thm] [see [@thm] @thm]', 'Theorem 1 and Lemma 1, a see Lemma 1 Theorem 1 see Theorem 1 Theorem 1']
    ])('shows the text around the references in %s', (source, expected) => {
        const blocks = renderBlocks(`${CITED_DIVS}\n\n${source}`);

        expect(inlineText(blocks[blocks.length - 1].c as PandocInline[]).replace(/\u00a0/g, ' ')).toBe(expected);
    });

    it('keeps the markup around references', () => {
        const html = renderFormat(`${CITED_DIVS}\n\n[see *x* @thm **y**] [\`@thm\` @thm] [**@thm**]`, 'html', ['--wrap=none']);

        expect(html).toContain(
            '<p>see <em>x</em> Theorem 1 <strong>y</strong> <code>@thm</code> Theorem 1 ' +
            '[<strong>Theorem 1</strong>]</p>'
        );
    });

    it.each(['[@thm; @doe]', '[@doe; @thm]', '@thm [@doe]', '@doe [see @thm]', '[@doe and @thm]'])(
        'leaves %s to citeproc, which has other citations', source => {
            const html = renderFormat(`${CITED_DIVS}\n\n${source}`, 'html', ['--wrap=none']);

            expect(html.replace(/<\/?span[^>]*>/g, '')).toContain(`<p>${source}</p>`);
        });

    it('preserves unknown citations for citeproc or other filters', () => {
        const blocks = renderBlocks([
            '::: {.proposition #prop:a title="Proposition &"}',
            'A proposition.',
            ':::',
            '',
            'Known @prop:a and unknown @missing.'
        ].join('\n'));
        const lastPara = blocks[blocks.length - 1];

        expect(inlineText(lastPara.c as PandocInline[])).toContain('Known Proposition 1');
        expect(JSON.stringify(lastPara)).toContain('"Cite"');
        expect(JSON.stringify(lastPara)).toContain('missing');
    });

    it('adds restrained default styling for HTML export', () => {
        const html = renderFormat([
            '::: {.theorem #thm title="Theorem &"}',
            'A theorem.',
            ':::',
            '',
            'See @thm.'
        ].join('\n'), 'html', ['-s']);

        expect(html).toContain('class="theorem pem-fenced-div"');
        expect(html).toContain('class="pem-fenced-div-title"');
        expect(html).toContain('<strong>Theorem 1</strong>');
        expect(html).toContain('border-left: 2px solid #8a8f98;');
        expect(html).toContain('padding-left: 1em;');
        expect(html).toContain('font-weight: 700;');
        expect(html).toContain('See Theorem 1.');
        expect(html).not.toMatch(/\.pem-fenced-div[^{}]*\{[^}]*background/s);
    });

    it('preserves all semantic fenced div classes for HTML export styling', () => {
        const html = renderFormat([
            '::: {.class1 .class2 #native}',
            'Native classes.',
            ':::',
            '',
            '::: class3 class4 #readable',
            'Readable classes.',
            ':::'
        ].join('\n'), 'html');

        expect(html).toContain('class="class1 class2 pem-fenced-div"');
        expect(html).toContain('class="class3 class4 pem-fenced-div"');
    });

    it('wraps LaTeX fenced div export with a no-fill left-rule block', () => {
        const latex = renderFormat([
            '::: {.theorem #thm title="Theorem &"}',
            'A theorem.',
            ':::',
            '',
            'See @thm.'
        ].join('\n'), 'latex', ['-s']);

        expect(latex).toContain('\\usepackage[most]{tcolorbox}');
        expect(latex).toContain('\\newtcolorbox{PEMFencedDivBox}');
        expect(latex).toContain('blanker,');
        expect(latex).toContain('borderline west={1.5pt}{0pt}{black!45}');
        expect(latex).toContain('\\begin{PEMFencedDivBox}');
        expect(latex).toContain('\\textbf{Theorem 1}');
        expect(latex).toContain('\\end{PEMFencedDivBox}');
        expect(latex).toContain('See Theorem 1.');
        expect(latex).not.toMatch(/colback|background/i);
    });

    it('assigns DOCX custom styles to fenced divs and generated titles', () => {
        const directory = mkdtempSync(join(tmpdir(), 'pem-fenced-div-docx-'));
        const outputPath = join(directory, 'output.docx');

        try {
            const result = runPandoc([
                '::: {.theorem #thm title="Theorem &"}',
                'A theorem.',
                ':::',
                '',
                'See @thm.'
            ].join('\n'), ['-t', 'docx', '-o', outputPath]);
            expect(result.status).toBe(0);

            const unzipResult = spawnSync('unzip', ['-p', outputPath, 'word/document.xml'], {
                encoding: 'utf8'
            });
            expect(unzipResult.status).toBe(0);
            expect(unzipResult.stdout).toContain('w:val="PEMFencedDiv"');
            expect(unzipResult.stdout).toContain('w:val="PEMFencedDivTitle"');
            expect(unzipResult.stdout).toContain('<w:b');
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('preserves semantic fenced div classes and bold titles for generic writers', () => {
        const markdown = renderFormat([
            '::: {.theorem #thm title="Theorem &"}',
            'A theorem.',
            ':::'
        ].join('\n'), 'markdown');

        expect(markdown).toContain('{#thm .theorem .pem-fenced-div title="Theorem &"}');
        expect(markdown).toContain('::: pem-fenced-div-title');
        expect(markdown).toContain('**Theorem 1**');
    });

    it('assigns ODT custom styles to fenced divs and generated titles', () => {
        const directory = mkdtempSync(join(tmpdir(), 'pem-fenced-div-odt-'));
        const outputPath = join(directory, 'output.odt');

        try {
            const result = runPandoc([
                '::: {.theorem #thm title="Theorem &"}',
                'A theorem.',
                ':::'
            ].join('\n'), ['-t', 'odt', '-o', outputPath]);
            expect(result.status).toBe(0);

            const unzipResult = spawnSync('unzip', ['-p', outputPath, 'content.xml'], {
                encoding: 'utf8'
            });
            expect(unzipResult.status).toBe(0);
            expect(unzipResult.stdout).toContain('text:style-name="PEM_20_Fenced_20_Div"');
            expect(unzipResult.stdout).toContain('text:style-name="PEM_20_Fenced_20_Div_20_Title"');
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    /** Get the attributes and the title of the only fenced div in a note. */
    function readDiv(opening: string): { classes: string[]; title: string } {
        const [block] = renderBlocks(`${opening}\nx\n:::`);
        const [, classes] = divAttr(block) as [string, string[]];
        const [title] = divContent(divContent(block)[0]);
        const [strong] = (title.c as PandocInline[]);
        return {
            classes: classes.filter(name => name !== 'pem-fenced-div'),
            title: inlineText(strong.c as PandocInline[])
        };
    }

    it.each([
        ['::: Theorem compact #thm title="Main theorem"', ['Theorem', 'compact'], 'Main theorem'],
        ['::: note title=\'a & (b)\' k="v w"', ['note'], 'a 1 (b)'],
        ['::: title="it\'s *so* good" note', ['note'], 'it\u2019s so good'],
        ['::: {.a title="b c"} d', ['a'], 'b c'],
        ['::: {.a k="b c"} The "best" d ::::', ['a'], 'The \u201cbest\u201d d'],
        ['::: \u5b9a\u7406 "one" {.a k="b c"}', ['a'], '\u5b9a\u7406 \u201cone\u201d']
    ])('reads the quotes in %s', (opening, classes, title) => {
        expect(readDiv(opening)).toEqual({ classes, title });
    });

    it.each([
        ['::: Case_&', 'Case 1'], ['::: &.&', '1.1'], [':::Case_&.&', 'Case 1.1'], ['::: Case', 'Case']
    ])('numbers the class of %s', (opening, title) => {
        expect(readDiv(opening).title).toBe(title);
    });

    it('numbers fenced divs in table cells and definitions along with the others', () => {
        const html = renderFormat([
            '::: {.a title="T &"}', 'x', ':::', '',
            '+-------------------+-----+',
            '| ::: a title="T &" | @c  |',
            '| x                 |     |',
            '|                   |     |',
            '| :::               |     |',
            '+-------------------+-----+', '',
            'Term', '', ':   ::: a #c title="T &"', '', '    x', '', '    :::'
        ].join('\n'), 'html');

        expect(Array.from(html.matchAll(/<strong>(.*?)<\/strong>/g), ([, title]) => title))
            .toEqual(['T 1', 'T 2', 'T 3']);
        expect(html).toContain('<td><p>T 3</p></td>');
    });

    it('leaves a fence alone in cells which only have text', () => {
        const html = renderFormat('| a |\n|---|\n| ::: a b |', 'html');

        expect(html).toContain('<td>::: a b</td>');
    });
});
