import { createDocumentLines } from '../../../../src/shared/blocks/sourceLines';
import { readHashMarkers } from '../../../../src/shared/lists/hashListMarkers';
import { createBlockOptions } from '../../../../src/shared/blocks/blockOptions';

const OPTIONS = createBlockOptions({ enableListsWithoutPrecedingBlankline: true });

describe('readHashMarkers', () => {
    const read = (text: string): Record<string, string> => Object.fromEntries(
        Array.from(readHashMarkers(createDocumentLines(text.split('\n')), OPTIONS),
            ([line, marker]) => [text.split('\n')[line].trim(), marker]));

    // The numbers are those of `pandoc -f markdown+lists_without_preceding_blankline -t native`.
    it.each([
        ['#. a\n#. b', { '#. a': '1.', '#. b': '2.' }],
        ['#. a\n\ntext\n\n#. b', { '#. a': '1.', '#. b': '1.' }],
        ['A.  x\n#.  b\n#.  c', { '#.  b': 'B.', '#.  c': 'C.' }],
        ['3. x\n#. b', { '#. b': '4.' }],
        ['iv. x\n#. b', { '#. b': 'v.' }],
        ['#) a\n#) b', { '#) a': '1)', '#) b': '2)' }],
        ['(#) a\n(#) b', { '(#) a': '(1)', '(#) b': '(2)' }],
        ['(c) x\n(#) b', { '(#) b': '(d)' }],
        ['#. a\n#) b', { '#. a': '1.', '#) b': '1)' }],
        ['#. a\n    #. b\n    #. c\n#. d', { '#. a': '1.', '#. b': '1.', '#. c': '2.', '#. d': '2.' }],
        ['```\n#. a\n```\n\n#. b', { '#. b': '1.' }]
    ])('numbers the items of %j', (text, expected) => {
        expect(read(text)).toEqual(expected);
    });

    it('has no numbers for a note without such items', () => {
        expect(readHashMarkers(createDocumentLines(['a # b', '1. c']), OPTIONS).size).toBe(0);
    });
});
