import { execFileSync } from 'child_process';
import { resolve } from 'path';

import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { replaceCitations } from '../../../src/shared/inline/citations';
import { DocumentDivs } from '../../../src/shared/document/documentDivs';
import { readDocsTable } from '../../helpers/docsTables';

const FILTERS = resolve(__dirname, '../../../lua_filter');
const LISTS = '+lists_without_preceding_blankline';

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { timeout: 3000 });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
        throw error;
    }
}

/** Exports a note with the scripts which the plugin uses. */
function exportNote(source: string): Document {
    const html = execFileSync('pandoc', [
        '-f', `${FILTERS}/CustomLabelReader.lua${LISTS}`, '--preserve-tabs', '-t', 'html', '--wrap=none',
        '--lua-filter', `${FILTERS}/FencedDivExtendedSyntax.lua`,
        '--lua-filter', `${FILTERS}/CustomLabelList.lua`
    ], { input: source, encoding: 'utf8', timeout: 5000, stdio: 'pipe' });
    return new DOMParser().parseFromString(html, 'text/html');
}

function straighten(text: string): string {
    return text.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, '\'').trim();
}

/** Gets the id, title, and depth of each div. */
function describeExport(note: Document): string[] {
    return Array.from(note.querySelectorAll('.pem-fenced-div'), div => {
        const title = Array.from(div.children)
            .find(child => child.classList.contains('pem-fenced-div-title'))?.textContent ?? '';
        let depth = 0;
        for (let parent = div.parentElement; parent; parent = parent.parentElement) {
            depth += parent.classList.contains('pem-fenced-div') ? 1 : 0;
        }
        return `${depth} #${div.id} ${straighten(title)}`;
    });
}

function describeViews(source: string): string[] {
    return DocumentDivs.read(source.split('\n'), DEFAULT_SETTINGS).all.map(div =>
        `${div.depth} #${div.attributes.id ?? ''} ${straighten(div.reference.blockTitleText)}`);
}

const pandocDescribe = hasPandoc() ? describe : describe.skip;

pandocDescribe('fenced divs in the views and in exports', () => {
    it.each([
        ['titles', [
            '::: Theorem #a title="Main & *x*"', 'x', ':::', '::: {.x title="A"} B', 'x', ':::',
            '::: The *main* "case" & -- {.x #b}', 'x', ':::', '::: {.x} a_b `c` $d$', 'x', ':::',
            '::: title="T &"', 'x', ':::', ':::title="U"', 'x', ':::', '::: {-} & Note', 'x', ':::'
        ]],
        ['numbers', [
            '::: Case & #a', ':::', '::: &.& Case', ':::', '::: 定理 &', ':::', '::: 引理 &', ':::',
            ':::Case_&', ':::', '::: {.a title="&"}', ':::', '::: {.b title="&"}', ':::',
            '::: Case AT\\\\&T title="AT\\\\&T &"', ':::', '::: Case title="AT\\&T &"', ':::'
        ]],
        ['closing fences', [
            '::: a b', '', 'x', ':::', '::: c d', '', '- x', ':::', 'text', '', '::: e f', '', '> x', '::::', ':::'
        ]],
        ['blocks directly after an opening', [
            '::: a b', '- x', '', '  ::: c d', '  y', '  :::', ':::', '::: e f', '> ::: g h', '> x', ':::',
            '::: i j', '# H', '::: k l', '```', ':::', '```', ':::', ':::'
        ]],
        ['nesting with native divs', [
            '::: {.n}', '::: a b', 'x', ':::', 'y', ':::', '::: a b', '::: {.n title="*x* y"}', 'x', ':::', ':::',
            '::: open one', 'x'
        ]],
        ['containers', [
            '- ::: a b', '  x', '  :::', '- y', '', 'T', '', ':   ::: c d', '    x', '    :::', '', '> ::: e f', '',
            '::: g h', 'x', ':::'
        ]],
        ['the examples in the documentation', ['Openings', 'Titles', 'Numbers'].flatMap(heading =>
            readDocsTable('fenced-divs.md', heading).flatMap(([opening]) => [opening, 'x', ':::', '']))],
        ['what is no div', [
            'text', '::: a b', 'x', '', '```', '::: a b', '```', '', '    ::: a b', '', '::: {a b} c', '',
            '| ::: a b |', '|---------|', '| ::: a b |', '', '::: a {b', '', '::: {.& }'
        ]]
    ])('agree on %s', (_name, lines) => {
        const source = lines.join('\n');

        expect(describeExport(exportNote(source))).toEqual(describeViews(source));
    });

    it.each([
        '见@thm 见 @thm 见[@thm] 见，@thm （@thm） a@thm',
        '[see @thm] [@thm, p. 3] [-@thm] -@thm [p. 3] [参见，@thm，第 3 页]',
        '[@thm; @lem] [@thm;@lem] [see @thm, a; also @lem b] [@thm; @doe] [@doe; @thm]',
        '@thm [p. 3] @thm [p. 3; @lem] @thm [@lem] @thm [@doe] @doe [@thm] @thm [（三）]',
        '[@thm and @lem [p]] [@thm and @doe] [@doe and @thm] [see [@lem] @thm]',
        '[see *x* @thm **y**] [**@thm**] [*see @thm*] ["@thm"] [@thm *] **x**@thm [^@thm]',
        '[see @thm](u) [@thm]{.underline} @thm [x](u) `[@thm]` \\[@thm] [\\@thm; @lem]',
        ...readDocsTable('fenced-divs.md', 'References').map(([source]) => source)
    ])('agree on the citations in %s', source => {
        const divs = '::: {.theorem #thm title="Theorem &"}\nA\n:::\n\n::: Lemma #lem title="Lemma &"\nB\n:::\n\n';
        const { labels } = DocumentDivs.read(divs.split('\n'), DEFAULT_SETTINGS);
        const shown = replaceCitations(source, key => labels.get(key)?.referenceText);
        const getText = (text: string): string | undefined => {
            const note = exportNote(divs + text);
            return Array.from(note.querySelectorAll('p')).pop()?.innerHTML.replace(/<\/?span[^>]*>/g, '');
        };

        expect(getText(source)).toBe(getText(shown));
    });

    it('keeps the blocks after a shorthand opening', () => {
        const div = exportNote('::: a b\n- x\n  - y\n\n# H\n:::').querySelector('.pem-fenced-div');

        expect(Array.from(div?.children ?? [], child => child.tagName)).toEqual(['DIV', 'UL', 'H1']);
        expect(div?.querySelector('ul ul')?.textContent).toContain('y');
    });

    it('keeps the markup of text which looks like an opening', () => {
        const note = exportNote('x\n::: a *b* {::P(#a)}\n\n```\n::: a b\n```\n\n::: a b\n{::P(#a)} y\n:::');

        expect(note.querySelector('p')?.innerHTML).toBe('x ::: a <em>b</em> (P1)');
        expect(note.querySelector('code')?.textContent).toBe('::: a b');
    });
});
