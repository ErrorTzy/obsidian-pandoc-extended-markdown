import { mayContainExtendedLists } from '../../../src/reading-mode/features/extended-lists/sourceLists';
import { isNativeOrderedMarker, readOrderedListMarker } from '../../../src/shared/lists/pandocOrderedLists';

const CHARACTERS = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)).concat('ä', '文');

/** All markers with up to two characters, and some longer ones, which the parser of lists knows. */
function getExtendedMarkers(): string[] {
    const numerals = [
        ...CHARACTERS,
        ...CHARACTERS.flatMap(first => CHARACTERS.map(second => first + second)),
        'xviii', 'MCMXCIX', '@good_example-1', '12345'
    ];
    return numerals.flatMap(numeral => [`(${numeral})`, `${numeral}.`, `${numeral})`]).filter(marker => {
        const parsed = readOrderedListMarker(`${marker}  x`);
        return parsed?.text === marker && !isNativeOrderedMarker(parsed);
    });
}

describe('the quick check for extended lists', () => {
    it('finds every marker which the parser of lists knows', () => {
        const markers = getExtendedMarkers();
        expect(markers).toEqual(expect.arrayContaining(['a.', '(1)', '#)', '(@)', '@a.', '@文)', 'iv.']));
        expect(markers.filter(marker => !mayContainExtendedLists(`text\n${marker}  x`))).toEqual([]);
        expect(markers.filter(marker => !mayContainExtendedLists(marker))).toEqual([]);
    });

    it.each(['   ', '> ', '>', '- ', '1. ', '1. - > ', ': ', '~ ', '[^1]: '])('finds a marker after %j', prefix => {
        expect(mayContainExtendedLists(`${prefix}(a) x`)).toBe(true);
    });

    it.each(['1. x', '2) x', '- x', 'word. x', '(see) x', 'p. 3', 'text (a) x', 'a.b x', '1. 2. x'])(
        'leaves %j to Obsidian', text => {
            expect(mayContainExtendedLists(text)).toBe(false);
        });
});
