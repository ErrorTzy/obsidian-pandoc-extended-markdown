import {
    BOLD_TERM,
    toggleTermStyle,
    UNDERLINED_TERM
} from '../../../../src/shared/textStyles/definitionTermStyles';
import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';

const OPTIONS = createTableOptions(DEFAULT_SETTINGS);
const toggleBold = (text: string): string => toggleTermStyle(text, BOLD_TERM, OPTIONS);
const toggleUnderline = (text: string): string => toggleTermStyle(text, UNDERLINED_TERM, OPTIONS);

describe('toggleTermStyle', () => {
    const PLAIN = 'Term 1\n:   Definition 1\n\nTerm 2\n\n~   Definition 2';

    it.each([
        ['bold', toggleBold, '**Term 1**\n:   Definition 1\n\n**Term 2**\n\n~   Definition 2'],
        [
            'an underline',
            toggleUnderline,
            '<span class="underline">Term 1</span>\n:   Definition 1\n\n' +
                '<span class="underline">Term 2</span>\n\n~   Definition 2'
        ]
    ])('gives all terms %s, and removes it again', (_name, toggle, styled) => {
        expect(toggle(PLAIN)).toBe(styled);
        expect(toggle(styled)).toBe(PLAIN);
    });

    it('removes the style from all terms if any of them has it', () => {
        expect(toggleBold('**A**\n: a\n\nB\n: b\n\n**C**\n: c')).toBe('A\n: a\n\nB\n: b\n\nC\n: c');
    });

    it('keeps other styles of the term', () => {
        const both = '<span class="underline">**A**</span>\n: a';
        expect(toggleUnderline('**A**\n: a')).toBe(both);
        expect(toggleUnderline(both)).toBe('**A**\n: a');
    });

    it('leaves terms alone of which only a part has the style', () => {
        const partial = '**A** or **B**\n: a';
        expect(toggleBold(partial)).toBe(partial);
    });

    it.each([
        ['  Term  \n  : a', '  **Term**  \n  : a'],
        ['> Term\n> : a', '> **Term**\n> : a'],
        ['- Term\n\n  : a', '- **Term**\n\n  : a'],
        ['1.\tTerm\n\n\t: a', '1.\t**Term**\n\n\t: a'],
        ['x[^1]\n\n[^1]: Term\n    : a', 'x[^1]\n\n[^1]: **Term**\n    : a'],
        ['A\n:   B\n    : b', '**A**\n:   **B**\n    : b'],
        ['::: {.note}\nTerm\n: a\n:::', '::: {.note}\n**Term**\n: a\n:::']
    ])('keeps what is around the term of %j', (text, styled) => {
        expect(toggleBold(text)).toBe(styled);
        expect(toggleBold(styled)).toBe(text);
    });

    it.each([
        ['nothing', ''],
        ['other blocks', '# Header\n\nParagraph\n\n- Item\n- Item'],
        ['fenced code', '```\nfoo\n: bar\n```'],
        ['indented code', '    foo\n    : bar'],
        ['a table with a caption', '| a |\n|---|\n| 1 |\n\n: Caption'],
        ['a heading', '# Heading\n: text'],
        ['a paragraph of several lines', 'a\nb\n: c']
    ])('does not change %s', (_name, text) => {
        expect(toggleBold(text)).toBe(text);
    });
});
