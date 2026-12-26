import { isRenderedNatively } from '../../../../src/live-preview/tables/nativeTables';
import { parseTableDocument } from '../../../../src/shared/document/documentTables';
import { ALL_TABLE_OPTIONS } from '../../../fixtures/pandocTables';

const TABLE = '| a | b |\n|---|:-:|\n| 1 | 2 |';

function isFirstTableNative(markdown: string): boolean {
    const lines = markdown.split('\n');
    return isRenderedNatively(parseTableDocument(lines, ALL_TABLE_OPTIONS).tables[0], lines);
}

describe('isRenderedNatively', () => {
    it('leaves tables which Obsidian shows like Pandoc to its table editor', () => {
        expect(isFirstTableNative(TABLE)).toBe(true);
        expect(isFirstTableNative(`Text\n\n${TABLE}\n\nText`)).toBe(true);
    });

    it('does not split cells at escaped pipes', () => {
        expect(isFirstTableNative('| a | b |\n|---|---|\n| x\\|y | 2 |')).toBe(true);
        expect(isFirstTableNative('| a | b |\n|---|---|\n| \\| | \\|\\| |')).toBe(true);
    });

    it.each([
        ['has a caption', `${TABLE}\n\n: Caption`],
        ['has relative column widths', `${TABLE}\n| ${'x'.repeat(80)} | y |`],
        ['has no outer pipes', 'a | b\n--|--\n1 | 2'],
        ['has an empty header', '|   |   |\n|---|---|\n| 1 | 2 |'],
        ['uses an Org mode separator', '| a | b |\n|---+---|\n| 1 | 2 |'],
        ['contains a pipe in code', '| a | b |\n|---|---|\n| `x|y` | 2 |'],
        ['is in a list item', `- item\n\n  ${TABLE.replace(/\n/g, '\n  ')}`],
        ['is a simple table', 'a   b\n--- ---\n1   2']
    ])('renders a table which %s', (_name, markdown) => {
        expect(isFirstTableNative(markdown)).toBe(false);
    });
});
