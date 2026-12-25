import { getAvailableOrderedMarkerStyles } from '../../../src/editor-extensions/listAutocompletion/utils/targetMarkerType';
import { OrderedMarkerReader } from '../../../src/editor-extensions/listAutocompletion/utils/orderedMarker';

function read(...lines: string[]): (string | null)[] {
    const reader = new OrderedMarkerReader(lines);
    // The order does not matter, although markers depend on those before them.
    const markers = lines.map((_, index) => lines.length - 1 - index).map(index => reader.read(index));
    return markers.reverse().map(marker => marker && `${marker.style} ${marker.ordinal}`);
}

describe('OrderedMarkerReader', () => {
    it.each([
        ['  12) item', 'decimal-one-paren 12'],
        ['b. item', 'lower-alpha-period 2'],
        ['i. item', 'lower-roman-period 1'],
        ['IV) item', 'upper-roman-one-paren 4'],
        ['1.', 'decimal-period 1'],
        ['(1) x', 'decimal-two-parens 1'],
        ['  (b) x', 'lower-alpha-two-parens 2'],
        ['(iv) x', 'lower-roman-two-parens 4'],
        ['(C)', 'upper-alpha-two-parens 3']
    ])('reads %s', (line, marker) => {
        expect(read(line)).toEqual([marker]);
    });

    it.each([
        '(see) x', '(a)x', '(a.) x', '(a x', '(12a) x', '()', '1.item',
        'Dr. Smith', 'etc. and so on', 'Done.', 'did. it', 'aa. x', 'Iv. x', 'p. 3'
    ])('takes %s for text, like Pandoc', line => {
        expect(read(line)).toEqual([null]);
    });

    it('takes i for a letter after others', () => {
        expect(read('h. x', 'i. x', 'j. x')).toEqual([
            'lower-alpha-period 8', 'lower-alpha-period 9', 'lower-alpha-period 10'
        ]);
    });

    it('takes a letter for a Roman numeral before one which is no letter', () => {
        expect(read('v. x', 'vi. x')).toEqual(['lower-roman-period 5', 'lower-roman-period 6']);
        expect(read('v. x', 'w. x')).toEqual(['lower-alpha-period 22', 'lower-alpha-period 23']);
    });

    it('starts another list at a letter below Roman numerals which is none', () => {
        expect(read('i. x', 'h. x')).toEqual(['lower-roman-period 1', 'lower-alpha-period 8']);
    });

    it('tells lists apart by their delimiters', () => {
        expect(read('(a) x', '(i) y', '', 'h) x', 'i) y', '(i) z', '(ii) z')).toEqual([
            'lower-alpha-two-parens 1', 'lower-alpha-two-parens 9', null, 'lower-alpha-one-paren 8',
            'lower-alpha-one-paren 9', 'lower-roman-two-parens 1', 'lower-roman-two-parens 2'
        ]);
    });

    it('tells lists apart by their parents and by blank lines', () => {
        expect(read('a. x', '    h. x', 'b. x', '    i. x')[3]).toBe('lower-roman-period 1');
        expect(read('A. x', '    H) x', 'B. x', '    I) x')[3]).toBe('upper-roman-one-paren 1');
        expect(read('a. x', '', 'i. x')[2]).toBe('lower-roman-period 1');
    });
});

it('only offers decimal markers when fancy lists are disabled', () => {
    expect(getAvailableOrderedMarkerStyles({
        enableFancyLists: false,
        orderedListMarkerOrder: [
            'decimal-period', 'lower-alpha-period', 'decimal-one-paren', 'lower-roman-period'
        ]
    })).toEqual(['decimal-period', 'decimal-one-paren']);
});
