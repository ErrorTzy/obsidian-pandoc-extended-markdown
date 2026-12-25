import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { DocumentExamples } from '../../../../src/shared/document/documentExamples';
import { createBlockOptions } from '../../../../src/shared/blocks/blockOptions';

const read = (text: string): DocumentExamples => DocumentExamples.read(
    text, createBlockOptions({ ...DEFAULT_SETTINGS, enableListsWithoutPrecedingBlankline: false }));
const describeExamples = (text: string): string =>
    read(text).all.map(({ label, number }) => `${label}=${number}`).join(' ');

const GRID = [
    '+-----------+--------+',
    '| (@c) x    | (@) y  |',
    '|           |        |',
    '| (@d) x    | - z    |',
    '+-----------+--------+'
].join('\n');

describe('DocumentExamples', () => {
    // All numbers are those of Pandoc 3.14.
    it.each([
        ['in the order of the source', '(@a) x\n(@) y\n\ntext\n\n(@b) z', 'a=1 =2 b=3'],
        ['with the number of the first one for a repeated label', '(@a) x\n\nt\n\n(@a) y\n\nt\n\n(@b) z', 'a=1 a=1 b=2'],
        ['in quotes and fenced divs', '> (@a) x\n\n::: note\n(@b) y\n:::\n\n(@c) z', 'a=1 b=2 c=3'],
        ['in footnotes, where they are defined', '(@a) x[^1]\n\n[^1]: (@f) y\n\n(@b) z', 'a=1 f=2 b=3'],
        ['in the cells of a grid table', `(@a) x\n\n${GRID}\n\n(@b) z`, 'a=1 c=2 d=3 =4 b=5'],
        ['between rules in a cell', '+-------+\n| ---   |\n|       |\n| (@a) x|\n|       |\n| ---   |\n|       |\n| (@b) y|\n+-------+', 'a=1 b=2'],
        ['not in properties', '---\n(@a) x\n---\n\n(@b) y', 'b=1'],
        ['not in the cells of a pipe table', '(@a) x\n\n| (@c) y | h |\n|---|---|\n| (@d) y | z |\n\n(@b) z', 'a=1 b=2'],
        ['with labels of any script', '(@ä) x\n(@文) y\n(@-a) z\n(@b_c-1) z', 'ä=1 文=2 -a=3 b_c-1=4'],
        ['only with labels which Pandoc reads', '(@b-) x\n\n(@c__d) x\n\n(@_) x\n\n(@a.b) x\n\n(@e) x', 'e=1'],
        ['not in code', '```\n(@a) x\n```\n\n    (@b) y\n\n(@c) z', 'c=1'],
        ['not in a paragraph', 'text\n(@a) x\n\n(@b) y (@b)', 'b=1'],
        ['not in the item of another example', '(@a) x\n\n    (@b) y\n\n(@c) z', 'a=1 c=2'],
        ['in another list only as the first list', '- x\n\n    (@a) y\n    (@b) y\n\n- z\n\n    (@c) y\n\n(@d) z', 'a=1 b=2 d=3'],
        ['without parentheses', '@a. x\n@. y\n\n@b) z\n\n(@c) z', 'a=1 =2 b=3 c=4'],
        ['without parentheses in quotes and cells', '> @a. x\n\n+-------+\n|@b. x  |\n|       |\n|- z    |\n+-------+\n\n@c.', 'a=1 b=2 c=3'],
        ['not in text with a label', 'see @a.\n\nme@b.c) x', ''],
        ['in a definition only as the first list', 'Term\n\n:   x\n\n    (@a) y\n\n:   z\n\n    (@b) y', 'a=1']
    ])('numbers examples %s', (_name, text, expected) => {
        expect(describeExamples(text)).toBe(expected);
    });

    it('finds examples by line, table, and label', () => {
        const examples = read(`(@a) [ ] **x**\n\n${GRID}\n\n> (@a) again`);
        expect(examples.getAt(0)).toMatchObject({ label: 'a', content: '**x**', number: 1 });
        expect(examples.getAt(2)).toBeNull();
        expect(examples.getInTable(2).map(({ cell, number }) => [cell, number])).toEqual([[0, 2], [0, 3], [1, 4]]);
        expect(examples.getAt(8)).toMatchObject({ isDuplicate: true, number: 1 });
        expect(examples.getLabeled('a')).toBe(examples.getAt(0));
        expect(examples.getLabeled('b')).toBeNull();
    });
});
