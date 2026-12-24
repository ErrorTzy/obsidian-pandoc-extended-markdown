import type { DefinitionDomSignature } from '../../../src/reading-mode/features/definition-lists/definitionSignature';
import { matchesCompleteRawDefinitionText } from '../../../src/reading-mode/features/definition-lists/definitionTextMatcher';

const createSignature = (items: [string, ...string[]][]): DefinitionDomSignature => ({
    items: items.map(([termText, ...definitionTexts]) => ({ termText, definitionTexts }))
}) as DefinitionDomSignature;

const matches = (text: string, ...items: [string, ...string[]][]): boolean =>
    matchesCompleteRawDefinitionText(text, createSignature(items));

describe('matchesCompleteRawDefinitionText', () => {
    it('compares all terms and definitions', () => {
        expect(matches('A\n: one\nmore\n~ two\nB\n: three', ['A', 'one more', 'two'], ['B', 'three']))
            .toBe(true);
        expect(matches('A\n: one\nmore', ['A', 'one'])).toBe(false);
        expect(matches('A\n: one', ['A', 'one more'])).toBe(false);
        expect(matches('A\n: one', ['A', 'one'], ['B', 'two'])).toBe(false);
        expect(matches('A\n: one\nB\n: two', ['A', 'one'])).toBe(false);
    });

    it('ignores styles whose attributes are on several lines', () => {
        expect(matches('A\n: [one]{.smallcaps\nkey=value}\nB\n: two', ['A', 'one'], ['B', 'two']))
            .toBe(true);
    });

    it('takes no longer for a list with thousands of definitions', () => {
        const items = Array.from({ length: 6000 }, (_, index): [string, string] =>
            [`Term ${index}`, `Text ${index}`]);
        const text = items.map(([term, definition]) => `${term}\n: ${definition}`).join('\n');
        const start = performance.now();

        expect(matches(text, ...items)).toBe(true);
        expect(matches(`${text} other`, ...items)).toBe(false);
        expect(performance.now() - start).toBeLessThan(1000);
    });
});
