import {
    formatOrderedListMarker,
    getAvailableOrderedMarkerStyles,
    parseOrderedListMarker
} from '../../../../src/shared/lists/orderedListMarkers';

describe('orderedListMarkers', () => {
    it('parses decimal, alpha, and roman markers with delimiters', () => {
        expect(parseOrderedListMarker('  12) item')).toMatchObject({
            indent: '  ',
            indentColumns: 2,
            style: 'decimal-one-paren',
            ordinal: 12,
            delimiter: ')',
            spaces: ' ',
            content: 'item'
        });
        expect(parseOrderedListMarker('b. item')).toMatchObject({
            style: 'lower-alpha-period',
            ordinal: 2
        });
        expect(parseOrderedListMarker('IV) item')).toMatchObject({
            style: 'upper-roman-one-paren',
            ordinal: 4
        });
    });

    it.each([
        ['(1) x', 'decimal-two-parens', 1],
        ['  (b) x', 'lower-alpha-two-parens', 2],
        ['(iv) x', 'lower-roman-two-parens', 4],
        ['(C)', 'upper-alpha-two-parens', 3],
        ['(XI) x', 'upper-roman-two-parens', 11]
    ])('parses and formats the marker of %s', (line, style, ordinal) => {
        const marker = parseOrderedListMarker(line);
        expect(marker).toMatchObject({ style, ordinal, delimiter: '()' });
        expect(formatOrderedListMarker(marker!.style, marker!.ordinal)).toBe(line.trim().split(' ')[0]);
    });

    it.each(['(see) x', '(a)x', '(a.) x', '(a x', '(12a) x', '()'])('takes %s for text', line => {
        expect(parseOrderedListMarker(line)).toBeNull();
    });

    it('tells lists apart by their delimiters', () => {
        const lines = ['(a) x', '(i) y', '', 'h) x', 'i) y', '(i) z', '(ii) z'];
        expect(lines.map((line, index) => parseOrderedListMarker(line, lines, index)?.style)).toEqual([
            'lower-alpha-two-parens', 'lower-alpha-two-parens', undefined, 'lower-alpha-one-paren',
            'lower-alpha-one-paren', 'lower-roman-two-parens', 'lower-roman-two-parens'
        ]);
    });

    it('formats ordered markers from style and ordinal', () => {
        expect(formatOrderedListMarker('decimal-period', 3)).toBe('3.');
        expect(formatOrderedListMarker('lower-alpha-period', 2)).toBe('b.');
        expect(formatOrderedListMarker('lower-roman-period', 4)).toBe('iv.');
        expect(formatOrderedListMarker('upper-alpha-one-paren', 3)).toBe('C)');
    });

    it('does not parse ordered-looking text without marker spacing', () => {
        expect(parseOrderedListMarker('1.item')).toBeNull();
        expect(parseOrderedListMarker('1.')).toMatchObject({
            style: 'decimal-period',
            ordinal: 1
        });
    });

    it('uses previous same-indent context to disambiguate i as alpha', () => {
        const lines = ['h. eighth', 'i. ninth', 'j. tenth'];

        expect(parseOrderedListMarker(lines[1], lines, 1)).toMatchObject({
            style: 'lower-alpha-period',
            ordinal: 9
        });
        expect(parseOrderedListMarker(lines[2], lines, 2)).toMatchObject({
            style: 'lower-alpha-period',
            ordinal: 10
        });
        expect(parseOrderedListMarker('i. first')).toMatchObject({
            style: 'lower-roman-period',
            ordinal: 1
        });
    });

    it('starts another list at a letter below Roman numerals which is none', () => {
        const lines = ['i. first roman', 'h. eighth'];

        expect(parseOrderedListMarker(lines[1], lines, 1)).toMatchObject({
            style: 'lower-alpha-period',
            ordinal: 8
        });
    });

    it.each(['Dr. Smith', 'etc. and so on', 'Done.', 'did. it', 'aa. x', 'Iv. x', 'p. 3'])(
        'takes %s for text, like Pandoc', line => {
            expect(parseOrderedListMarker(line)).toBeNull();
        });

    it('repeats the last letter, as Pandoc has no markers with two', () => {
        expect(formatOrderedListMarker('lower-alpha-period', 26)).toBe('z.');
        expect(formatOrderedListMarker('upper-alpha-one-paren', 27)).toBe('Z)');
    });

    it('treats first same-group i markers as roman even when unrelated previous children are alphabetic', () => {
        const lines = [
            'a. earlier parent',
            '    h. unrelated alphabetic child',
            'b. parent',
            '    i. first child'
        ];

        expect(parseOrderedListMarker(lines[3], lines, 3)).toMatchObject({
            style: 'lower-roman-period',
            ordinal: 1
        });
    });

    it('treats ambiguous i markers after blank lines as roman starts of independent list chunks', () => {
        const lines = [
            'a. previous chunk',
            '',
            'i. independent roman chunk'
        ];

        expect(parseOrderedListMarker(lines[2], lines, 2)).toMatchObject({
            style: 'lower-roman-period',
            ordinal: 1
        });
    });

    it('treats first same-group I parenthesis markers as roman even when unrelated previous children are alphabetic', () => {
        const lines = [
            'A. earlier parent',
            '    H) unrelated alphabetic child',
            'B. parent',
            '    I) first child'
        ];

        expect(parseOrderedListMarker(lines[3], lines, 3)).toMatchObject({
            style: 'upper-roman-one-paren',
            ordinal: 1
        });
    });

    it('filters alpha and roman styles when fancy lists are disabled', () => {
        expect(getAvailableOrderedMarkerStyles({
            enableFancyLists: false,
            orderedListMarkerOrder: [
                'decimal-period',
                'lower-alpha-period',
                'decimal-one-paren',
                'lower-roman-period'
            ]
        })).toEqual(['decimal-period', 'decimal-one-paren']);
    });
});
