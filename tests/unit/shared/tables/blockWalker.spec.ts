import { walkPandocBlocks } from '../../../../src/shared/tables/blockWalker';
import { createDocumentLines } from '../../../../src/shared/tables/documentTables';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../../src/shared/utils/tableOptions';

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

// All blocks are those of Pandoc 3.11 with `lists_without_preceding_blankline`.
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
});
