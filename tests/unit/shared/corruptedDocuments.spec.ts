import { replaceReferences } from '../../../src/shared/rendering/references';
import { joinInlineLines } from '../../../src/shared/tables/cellSource';
import { parseTableDocument } from '../../../src/shared/document/documentTables';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { readDefinedTerms } from '../../../src/shared/document/documentDefinitions';
import { readDefinedNotes } from '../../../src/shared/document/documentNotes';
import { createBlockOptions } from '../../../src/shared/blocks/blockOptions';

/**
 * Each of these texts takes well below 0.5 seconds, unless something in it is searched
 * again and again. Then it takes several seconds, or is nested too deeply to be read.
 */
const MAX_DURATION_MS = 2000;

const parseTables = (text: string): unknown => parseTableDocument(
    text.split('\n'), createBlockOptions(DEFAULT_SETTINGS));
const parseInterruptedParagraphs = (text: string): unknown => parseTableDocument(
    text.split('\n'), createBlockOptions({ ...DEFAULT_SETTINGS, enableListsWithoutPrecedingBlankline: true }));
const parseDefinitions = (text: string): unknown =>
    readDefinedTerms(text, createBlockOptions(DEFAULT_SETTINGS));
const readNotes = (text: string): unknown =>
    readDefinedNotes(text, createBlockOptions(DEFAULT_SETTINGS));
const processReferences = (text: string): unknown => replaceReferences(text, {
    getExampleNumber: () => undefined,
    getCustomLabel: () => 'P',
    getDivReference: () => undefined
});

/** Lines which are each nested one level deeper than the one before. */
const createStairs = (indentation: string, steps: number, content: string): string =>
    Array.from({ length: steps }, (_, step) => indentation.repeat(step) + content).join('\n');

describe('corrupted documents', () => {
    it.each<[string, (text: string) => unknown, string]>([
        ['LaTeX environments', parseDefinitions, '\\begin{x}\n\n: a\n\n'.repeat(10_000)],
        ['HTML comments', joinInlineLines, '<!-- a '.repeat(100_000)],
        ['HTML tables', parseTables, '<table>\n\n'.repeat(30_000)],
        ['footnote references', readNotes, `[^a]: b\n\n${'[^'.repeat(120_000)}`],
        ['custom labels', processReferences, '{::'.repeat(80_000)],
        ['wikilinks', joinInlineLines, '[[a'.repeat(80_000)],
        ['formulas between lists', parseInterruptedParagraphs, 'x $$ `a\n- y $$ <b c=" \\d{\n'.repeat(10_000)]
    ])('reads thousands of unclosed %s in linear time', (_name, read, text) => {
        const start = performance.now();
        read(text);

        expect(performance.now() - start).toBeLessThan(MAX_DURATION_MS);
    });

    it.each<[string, (text: string) => unknown, string]>([
        ['spaces', joinInlineLines, `a${' '.repeat(150_000)}b`],
        ['full stops after a reference', processReferences, `@a${'.'.repeat(150_000)}b`],
        ['quoted definitions', parseDefinitions, createStairs('> ', 500, ': a')]
    ])('reads a long run of %s in linear time', (_name, read, text) => {
        const start = performance.now();
        read(text);

        expect(performance.now() - start).toBeLessThan(MAX_DURATION_MS);
    });

    it.each([
        ['bullets', '- '], ['numbers', '1. '], ['quotes', '> '], ['footnotes', '[^a]: ']
    ])('reads thousands of nested %s in one line', (_name, marker) => {
        const text = `${marker.repeat(5000)}a\n\n| a |\n|---|\n| b |`;

        expect(parseTables(text)).toMatchObject({ tables: [{ table: { kind: 'pipe' } }] });
    });

    it('still finds tables in a hundred containers', () => {
        const createTable = (depth: number): string =>
            ['| a |', '|---|', '| b |'].map(line => '> '.repeat(depth) + line).join('\n');

        expect(parseTables(createTable(99))).toMatchObject({ tables: [{}] });
        expect(parseTables(createTable(200))).toMatchObject({ tables: [] });
    });
});
