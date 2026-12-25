import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { readDefinedNotes } from '../../../../src/shared/document/documentNotes';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';

const read = (note: string) => readDefinedNotes(note, createTableOptions(DEFAULT_SETTINGS));

/** Get what is before the position to which the panel goes, on its line. */
function getReference(note: string): string | null {
    const [{ referenceEnd }] = read(note);
    return referenceEnd && note.split('\n')[referenceEnd.line].slice(0, referenceEnd.ch);
}

describe('readDefinedNotes', () => {
    it.each([
        ['one line', 'x[^1]\n\n[^1]: a', 'a'],
        ['lazy lines', 'x[^1]\n\n[^1]: a\nb', 'a\nb'],
        ['several blocks', 'x[^1]\n\n[^1]: a\n    b\n\n    - c\n\nd', 'a\nb\n\n- c'],
        ['quotes', 'x[^1]\n\n> [^1]: a\n>\n>     b', 'a\n\nb'],
        ['list items', '- x[^1]\n\n  [^1]: a\n\n      b', 'a\n\nb'],
        ['blank lines around them', 'x[^1]\n\n[^1]:\n\n        code\n\ny', '    code'],
        ['nothing', 'x[^1]\n\n[^1]:', '']
    ])('reads footnotes with %s', (_name, note, text) => {
        expect(read(note)).toMatchObject([{ label: '1', text }]);
    });

    it('reads all footnotes in their order, also those without a reference', () => {
        expect(read('[^b]: 1\n\nx[^b]\n\n[^a]: 2')).toEqual([
            { label: 'b', text: '1', line: 0, referenceEnd: { line: 2, ch: 'x[^b]'.length } },
            { label: 'a', text: '2', line: 4, referenceEnd: null }
        ]);
    });

    it('ignores footnotes in code', () => {
        expect(read('x[^1]\n\n```\n[^1]: a\n```')).toEqual([]);
    });

    it.each([
        ['after code', '`[^1]` y[^1] z[^1]', '`[^1]` y[^1]'],
        ['in a heading', '# x[^1]\n\ny[^1]', '# x[^1]'],
        ['in a term', 'x[^1]\n:   y[^1]', 'x[^1]'],
        ['in a list in a quote', '> - x\n>\t y[^1]', '>\t y[^1]'],
        ['in an inline note', 'x^[a ^[b] c[^1]]', 'x^[a ^[b] c[^1]'],
        ['in a cell', '| a | `|` b[^1] |\n|---|---|\n| c | d |', '| a | `|` b[^1]'],
        ['in a grid cell', '+---+--------+\n| a | b      |\n|   | c[^1]  |\n+---+--------+', '|   | c[^1]'],
        ['in a caption below a cell', '| a[^1] |\n|---|\n\n: b[^1]', '| a[^1]'],
        ['in the second line of a caption', '| a |\n|---|\n\n: b\nc[^1]', 'c[^1]']
    ])('finds the first reference %s', (_name, text, reference) => {
        expect(getReference(`${text}\n\n[^1]: note`)).toBe(reference);
    });

    it('ignores references in other footnotes, which Pandoc does not resolve', () => {
        expect(getReference('x\n\n[^1]: a\n\n[^2]: b[^1]')).toBeNull();
    });
});
