import { walkPandocBlocks } from '../../../../src/shared/blocks/blockWalker';
import { createDocumentLines } from '../../../../src/shared/document/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';

function walk(text: string, visitor: Parameters<typeof walkPandocBlocks>[2]): void {
    const options = createTableOptions({ ...DEFAULT_SETTINGS, enableListsWithoutPrecedingBlankline: true });
    walkPandocBlocks(createDocumentLines(text.split('\n')), options, visitor);
}

/** Write items as `-`, paragraphs as their text, and the depth of both as `>`. */
function describeBlocks(text: string): string {
    const blocks: { depth: number; text: string }[] = [];
    walk(text, {
        onListItem: ({ depth }) => void blocks.push({ depth, text: '' }),
        onParagraph: ({ depth, texts }, start, end) => void blocks.push({
            depth, text: texts.slice(start, end + 1).map(line => line.trim()).join(' ')
        })
    });
    return blocks.map(({ depth, text: content }) => '>'.repeat(depth) + (content || '-')).join(' | ');
}

// All blocks are those of Pandoc 3.14 with `lists_without_preceding_blankline`.
describe('walkPandocBlocks', () => {
    it.each([
        ['a list with the number one', '- a. x\n  b. y', '- | >- | >>x | >- | >>y'],
        ['a hash list', '- #. x', '- | >- | >>x'],
        ['no list with another number', '- b. x\n\n      c. y', '- | >b. x'],
        ['an item with another number of a list', '- a. x\n\n  #. y\n\n  f. z', '- | >- | >>x | >- | >>y | >- | >>z'],
        ['no item with another delimiter', '- a. x\n  b) y', '- | >- | >>x | >b) y'],
        ['the first example of the note', '- (@a) x\n- (@b) y', '- | >- | >>x | - | >(@b) y'],
        ['the first example again', '(@a) x\n\n- (@a) y\n- (@) z', '- | >x | - | >- | >>y | - | >(@) z']
    ])('finds %s in a list item', (_name, text, expected) => {
        expect(describeBlocks(text)).toBe(expected);
    });

    it.each([
        ['A.  x\n#.  y', [0]],
        // More than one space has to follow the markers of these lists, as in `A. Smith`.
        ['A.  x\n#. y', [0, 1]],
        ['II. x\n#. y', [0, 1]],
        ['A.  x\n#.', [0]],
        ['A) x\n#) y', [0]],
        ['a. x\n#. y\n#) z', [0, 2]]
    ])('finds the lists in %j', (text, expected) => {
        const starts: number[] = [];
        walk(text, {
            onListItem: (_container, start, _end, _item, continuesList) => {
                starts.push(...continuesList ? [] : [start]);
            }
        });
        expect(starts).toEqual(expected);
    });

    it.each([
        ['a formula', 'a $$\n(@x) = 1\n- b\n$$ c\n- d', 'a $$ (@x) = 1 - b $$ c | - | >d'],
        ['a formula in a list item', '- a $x\n  - b$ c', '- | >a $x - b$ c'],
        ['a formula at the start of a paragraph', '$$\n#. b\n$$', '$$ #. b $$'],
        ['code', 'a `b\n- c` d', 'a `b - c` d'],
        ['an HTML tag', 'a <b c="\n- d"> e', 'a <b c=" - d"> e'],
        ['the arguments of a command', 'a \\foo{\n- d} e', 'a \\foo{ - d} e'],
        ['code after a paragraph', 'a\n```js\n- b\n```\nc', 'a | c'],
        ['the second one of two formulas', 'a $x$ $y\n- z$', 'a $x$ $y - z$']
    ])('finds no list in %s', (_name, text, expected) => {
        expect(describeBlocks(text)).toBe(expected);
    });

    it.each([
        ['a formula which does not end', 'a $$\n- b', 'a $$ | - | >b'],
        ['a formula which does not end in its paragraph', 'a $$\n- b\n\n$$', 'a $$ | - | >b | $$'],
        ['dollars which are no formula', 'a $ x\n- b$', 'a $ x | - | >b$'],
        ['code in a list item', '- a `b\n  - c` d', '- | >a `b | >- | >>c` d']
    ])('finds a list after %s', (_name, text, expected) => {
        expect(describeBlocks(text)).toBe(expected);
    });

    it('finds no code whose fence is only closed in a quote', () => {
        expect(describeBlocks('a\n```js\nb\n> ```\nc')).toBe('a ```js b > ``` c');
    });

    it.each([
        ['\\newcommand{\\a}{b}\ntext', 'text'],
        ['\\hypertarget{a}{b}\ntext', 'text'],
        ['\\newtoggle{a}\n\\toggletrue{a}\ntext', 'text'],
        ['\\textbf{a}\ntext', '\\textbf{a} text']
    ])('finds the paragraph in %j', (text, expected) => {
        expect(describeBlocks(text)).toBe(expected);
    });

    it.each([
        ['after one blank line', 'A\n\n: x', ['A']],
        ['not after two of them', 'A\n\n\n: x', []],
        ['after any number of them in the rest of a list', 'A\n: x\n\nB\n\n\n\n: y', ['A', 'B']],
        ['not after a list which has ended', 'A\n: x\n\ntext\n\nB\n\n\n: y', ['A']],
        ['not above a table caption', 'A\n\n: x\n\n| a |\n|---|', []],
        ['above what would be a caption in the rest of a list', 'A\n: x\n\nB\n\n: y\n\n| a |\n|---|', ['A', 'B']],
        ['not in a heading', '# A\n: x', []],
        ['in any line in the rest of a list', 'A\n: x\n\n# B\n: y\n\n- C\n: z', ['A', '# B', '- C']],
        ['in a quote', '> A\n> : x\n>\n> B\n>\n>\n> : y', ['A', 'B']]
    ])('finds terms %s', (_name, text, expected) => {
        const terms: string[] = [];
        walk(text, {
            onBlock: ({ texts }, start, _end, kind) => {
                terms.push(...kind === 'definition' ? [texts[start]] : []);
            }
        });
        expect(terms).toEqual(expected);
    });

    it('finds the quote below a link definition whose text looks like the title', () => {
        expect(describeBlocks('[a]: /url\n> "b"')).toBe('>"b"');
    });

    it.each(['\\foo{x}', '<?x?>', '<section>'])('finds a paragraph in an indented line after %s', start => {
        expect(describeBlocks(`${start}\n    a\n- b`)).toBe('a | - | >b');
        expect(describeBlocks(`${start}\n\n    a`)).toBe('');
    });
});
