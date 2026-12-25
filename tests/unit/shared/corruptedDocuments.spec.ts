import { findPandocDefinitionListBlocks } from '../../../src/shared/utils/definitionListParser';
import { replaceReferences } from '../../../src/shared/rendering/references';
import { joinInlineLines } from '../../../src/shared/tables/cellSource';
import { parseTableDocument } from '../../../src/shared/tables/documentTables';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { readDefinedNotes } from '../../../src/shared/utils/documentNotes';
import { ListBlockValidator } from '../../../src/shared/utils/listBlockValidator';
import { PandocBlockEntryWhitespace } from '../../../src/shared/utils/pandocBlockEntryWhitespace';
import { createTableOptions } from '../../../src/shared/utils/tableOptions';

/**
 * Each of these texts takes well below 0.5 seconds, unless something in it is searched
 * again and again. Then it takes several seconds, or is nested too deeply to be read.
 */
const MAX_DURATION_MS = 2000;

const analyzeLists = (text: string): unknown => ListBlockValidator.analyzeListBlocks(
    text.split('\n'), { enableListsWithoutPrecedingBlankline: true }, true);
const parseTables = (text: string): unknown => parseTableDocument(
    text.split('\n'), createTableOptions(DEFAULT_SETTINGS));
const parseInterruptedParagraphs = (text: string): unknown => parseTableDocument(
    text.split('\n'), createTableOptions({ ...DEFAULT_SETTINGS, enableListsWithoutPrecedingBlankline: true }));
const parseDefinitions = (text: string): unknown =>
    findPandocDefinitionListBlocks(text, DEFAULT_SETTINGS);
const readNotes = (text: string): unknown =>
    readDefinedNotes(text, createTableOptions(DEFAULT_SETTINGS));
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
        ['LaTeX environments (lists)', analyzeLists, '\\begin{x}\n\n'.repeat(10_000)],
        ['LaTeX environments (definitions)', parseDefinitions, '\\begin{x}\n\n: a\n\n'.repeat(10_000)],
        ['HTML comments', joinInlineLines, '<!-- a '.repeat(100_000)],
        ['HTML tables', analyzeLists, '<table>\n\n'.repeat(30_000)],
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

    it('finds definitions in up to a hundred quotes', () => {
        const createDefinition = (depth: number): string =>
            ['Term', ':   Text'].map(line => '> '.repeat(depth) + line).join('\n');

        expect(findPandocDefinitionListBlocks(createDefinition(100))).toHaveLength(1);
        expect(findPandocDefinitionListBlocks(createDefinition(101))).toEqual([]);
    });

    it('still finds tables in a hundred containers', () => {
        const createTable = (depth: number): string =>
            ['| a |', '|---|', '| b |'].map(line => '> '.repeat(depth) + line).join('\n');

        expect(parseTables(createTable(99))).toMatchObject({ tables: [{}] });
        expect(parseTables(createTable(200))).toMatchObject({ tables: [] });
    });

    it('closes the HTML containers around a closing tag', () => {
        const whitespace = new PandocBlockEntryWhitespace();
        const lines = ['<table>', '<tr>', '<td>', 'a'];
        lines.slice(0, 3).forEach((line, index) => whitespace.openHtml(lines, index, line));

        expect(whitespace.closeHtml('text')).toBe(false);
        expect(whitespace.closeHtml('</div>')).toBe(false);
        expect(whitespace.closeHtml('</tr>')).toBe(true);
        expect(whitespace.closeHtml('</td>')).toBe(false);
        expect(whitespace.closeHtml('</tr>')).toBe(false);
        expect(whitespace.closeHtml('</table>')).toBe(true);
    });
});
