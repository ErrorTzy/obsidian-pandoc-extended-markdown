import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { readDefinedTerms } from '../../../../src/shared/document/documentDefinitions';
import { createBlockOptions } from '../../../../src/shared/blocks/blockOptions';

/** Read the terms of a note, each with its definitions. */
const read = (note: string): Array<[string, ...string[]]> =>
    readDefinedTerms(note, createBlockOptions(DEFAULT_SETTINGS))
        .map(({ term, definitions }) => [term, ...definitions]);

describe('readDefinedTerms', () => {
    it.each<[string, string, Array<[string, ...string[]]>]>([
        ['both markers', 'A\n: a\n\nB\n~ b1\n~ b2', [['A', 'a'], ['B', 'b1', 'b2']]],
        ['markup in terms', '**A**\n: a\n\n*B*\n: b', [['**A**', 'a'], ['*B*', 'b']]],
        ['loose definitions', 'A\n\n: a\n\nB\n\n~ b', [['A', 'a'], ['B', 'b']]],
        ['several blocks', 'A\n: a1\n\n  a2\n\n  - a3\n\n: b\n\nB\n: c', [['A', 'a1\n\na2\n\n- a3', 'b'], ['B', 'c']]],
        ['lazy lines', 'A\n:   a\nb', [['A', 'a\nb']]],
        ['quotes', '> A\n> : a', [['A', 'a']]],
        ['list items', '- x\n- A\n\n  : a', [['A', 'a']]],
        ['other definitions', 'A\n:   B\n    : b', [['A', 'B\n: b'], ['B', 'b']]],
        ['a term after a list', '* x\n- y\n\n**A**\n: a', [['**A**', 'a']]]
    ])('reads %s', (_name, note, terms) => {
        expect(read(note)).toEqual(terms);
    });

    it.each([
        ['code', '```yaml\nkey\n: value\n```'],
        ['the caption of a table', '| a | b |\n|---|---|\n| 1 | 2 |\n\n: Caption'],
        ['a paragraph which is too far away', 'A\n\n\n\n: a'],
        ['the line below a heading', '# A\n~ a'],
        ['properties', '---\nkey\n: value\n---']
    ])('does not take %s for a definition', (_name, note) => {
        expect(read(note)).toEqual([]);
    });

    it('finds the start of a term behind the markers and tabs before it', () => {
        const positions = readDefinedTerms('A\n: a\n\n> \t B\n> : b', createBlockOptions(DEFAULT_SETTINGS))
            .map(({ position }) => position);
        expect(positions).toEqual([{ line: 0, ch: 0 }, { line: 3, ch: 4 }]);
    });
});
