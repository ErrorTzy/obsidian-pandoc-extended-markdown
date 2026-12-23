import {
    joinInlineLines,
    prepareBlockContent
} from '../../../../src/shared/tables/cellSource';
import {
    countNoteReferences,
    replaceNoteReferences
} from '../../../../src/shared/tables/noteReferences';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';

const prepare = (source: string) =>
    prepareBlockContent(source, ALL_TABLE_OPTIONS, index => `<placeholder-${index}>`);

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

    it('replaces nested tables with placeholders', () => {
        const content = prepare('text\n\n+---+\n| a |\n+---+');

        expect(content.markdown).toContain('<placeholder-0>');
        expect(content.markdown).not.toContain('+---+');
        expect(content.nestedTables.map(table => table.kind)).toEqual(['grid']);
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
        expect(countNoteReferences('`[^a]` [^a]: Text [^b]', labels)).toBe(1);
    });
});
