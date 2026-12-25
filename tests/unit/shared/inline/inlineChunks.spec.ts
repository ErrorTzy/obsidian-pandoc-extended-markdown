import { getWikilinkEnd } from '../../../../src/shared/inline/inlineChunks';
import { getShownTexts } from '../../../../src/shared/inline/shownText';

/** What Obsidian shows for the wikilink at the start of a text, or null if there is none. */
const show = (source: string): string | null => {
    const end = getWikilinkEnd(source, 0);
    return end === null ? null : getShownTexts(source.slice(0, end))[0].text;
};

/** All of this is what Obsidian does in Reading mode. */
describe('wikilinks', () => {
    it.each([
        ['[[a]] b', '[a]'],
        ['[[a|b]]', '[b]'],
        ['[[a[b]]', '[a[b]'],
        ['[[|x]]', '[|x]'],
        ['[[a|b[c]]', '[b[c]'],
        ['[[a]b]]', '[a]b]'],
        ['[[[a]] b', '[[a]'],
        ['[[a|b|c]]', '[b|c]']
    ])('reads the one in %s', (source, shown) => {
        expect(show(source)).toBe(shown);
    });

    it.each(['[[]]', '[[a]', '[[a\nb]]', '[[a [[b]]', '[a]]'])('reads none at the start of %s', source => {
        expect(show(source)).toBeNull();
    });
});
