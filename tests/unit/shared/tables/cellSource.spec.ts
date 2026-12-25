import type { PandocBlockOptions } from '../../../../src/shared/blocks/blockWalker';

import {
    joinInlineLines,
    prepareBlockContent
} from '../../../../src/shared/tables/cellSource';
import {
    countNoteReferences,
    replaceNoteReferences
} from '../../../../src/shared/inline/noteReferences';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';

const prepare = (source: string, options: Partial<PandocBlockOptions> = {}) =>
    prepareBlockContent(source, { ...ALL_TABLE_OPTIONS, ...options }, index => `<placeholder-${index}>`);

describe('joinInlineLines', () => {
    it.each([
        ['soft break', 'one\ntwo', 'one two'],
        ['backslash break', 'one\\\ntwo', 'one<br>two'],
        ['trailing spaces', 'one  \ntwo', 'one<br>two'],
        ['break in code', '`one\ntwo`', '`one two`'],
        ['escaped wikilink alias', '[[Note\\|alias]]', '[[Note|alias]]']
    ])('joins a %s', (_name, source, expected) => {
        expect(joinInlineLines(source)).toBe(expected);
    });

    it('transforms text but not code or math', () => {
        expect(joinInlineLines('ab `ab` $ab$', text => text.toUpperCase())).toBe('AB `ab` $ab$');
    });
});

describe('prepareBlockContent', () => {
    it('treats a single paragraph as inline content', () => {
        expect(prepare('one\ntwo')).toMatchObject({ inline: true, markdown: 'one two' });
    });

    it('keeps blocks and joins the lines of their paragraphs', () => {
        expect(prepare('one\ntwo\n\n- a\n- b')).toMatchObject({
            inline: false,
            markdown: 'one two\n\n- a\n- b'
        });
    });

    it('gives numbers to items between rules', () => {
        expect(prepare('---\n\n#. x\n\n---\n\n#. y').markdown)
            .toBe('---\n\n1. x\n\n---\n\n1. y');
    });

    it('replaces nested tables with placeholders', () => {
        const content = prepare('text\n\n+---+\n| a |\n+---+');

        expect(content.markdown).toContain('<placeholder-0>');
        expect(content.markdown).not.toContain('+---+');
        expect(content.nestedBlocks).toMatchObject([{ kind: 'table', table: { kind: 'grid' } }]);
    });

    it.each([
        ['a div', 'a\n\n::: tip\nx\n\n- y\n:::\n\nb', 'x\n\n- y'],
        ['a div without an end', 'a\n\n::: tip\nx', 'x'],
        ['the outermost div', '::: a\n::: b\nx\n:::\n:::', '::: b\nx\n:::']
    ])('replaces %s with a placeholder', (_name, source, body) => {
        const content = prepare(source);

        expect(content.inline).toBe(false);
        expect(content.markdown).toContain('<placeholder-0>');
        expect(content.markdown).not.toContain(':::');
        expect(content.nestedBlocks).toEqual([{ kind: 'div', body }]);
    });

    it('replaces definition lists with placeholders, also where they are loose', () => {
        const content = prepare('a\n\nTerm\n\n:   Def\n\nb');

        expect(content.markdown).toBe('a\n\n<placeholder-0>\n\nb');
        expect(content.nestedBlocks).toMatchObject([{
            kind: 'definitions',
            items: [{ term: 'Term', definitions: [{ content: { texts: ['Def', ''] }, plainParagraphs: [false] }] }]
        }]);
    });

    it.each([
        ['after a number', '1. a\n#. b\n#. c', '1. a\n2. b\n3. c'],
        ['on their own', 'x\n\n#. a\n#. b', 'x\n\n1. a\n2. b'],
        ['with one digit, as wide as the #', '9. a\n#. b\n\n   c', '9. a\n0. b\n\n   c'],
        ['in other lists', '- a\n\n  1) b\n  #) c', '- a\n\n  1) b\n  2) c'],
        ['but not where they are other text', 'a #. b\n\n`#. c`\n\n    #. d', 'a #. b\n\n`#. c`\n\n    #. d'],
        ['but not after letters', 'B.  a\n#.  b', 'B.  a\n#.  b']
    ])('numbers items with a # %s', (_name, source, markdown) => {
        expect(prepare(source).markdown).toBe(markdown);
        expect(prepare(source, { hashLists: false }).markdown).toBe(source);
    });

    it.each([
        ['definition lists', 'Term\n\n:   Def', { definitionLists: false }],
        ['fenced divs', 'a\n\n::: {.note}\nb\n:::', { fencedDivs: false }]
    ])('leaves %s alone which are not enabled', (_name, source, options) => {
        expect(prepare(source, options).nestedBlocks).toEqual([]);
    });
});

describe('footnote references', () => {
    const labels = new Set(['a', 'b']);

    it('replaces known references and inline notes in order', () => {
        let number = 0;
        const replaced = replaceNoteReferences('x[^a] y^[inline [z]] w[^b] q[^c]', labels, label =>
            `<${label}${++number}>`);

        expect(replaced).toBe('x<a1> y<null2> w<b3> q[^c]');
    });

    it('ignores references in code and definitions', () => {
        expect(countNoteReferences('`[^a]`\n\n[^a]: Text [^b]\n\n> - [^b]: Text', labels)).toBe(1);
    });

    it('knows a reference before a colon, unlike a definition', () => {
        expect(countNoteReferences('see [^a]: x\n\n> b [^b]: x', labels)).toBe(2);
    });
});
