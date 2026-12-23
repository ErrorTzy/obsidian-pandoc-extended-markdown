import type { PandocBlockOptions } from '../../../../src/shared/tables/blockWalker';

import { renderPandocTable } from '../../../../src/shared/rendering/tableRenderer';
import { parseTableDocument } from '../../../../src/shared/tables/documentTables';
import {
    ALL_TABLE_OPTIONS,
    describeHtmlTables,
    describeParsedTables,
    readPandocTableCases
} from '../../../fixtures/pandocTables';

const PIPE = '| a | b |\n|---|---|\n| 1 | 2 |';
const SIMPLE = 'a   b\n--- ---\n1   2';
const MULTILINE = '-------\na   b\n--- ---\n1   2\n    3\n\n4   5\n-------';
const GRID = '+---+---+\n| a | b |\n+===+===+\n| 1 | 2 |\n+---+---+';

function parse(markdown: string, options: Partial<PandocBlockOptions> = {}) {
    return parseTableDocument(markdown.split('\n'), { ...ALL_TABLE_OPTIONS, ...options });
}

function renderFirst(markdown: string): HTMLTableElement {
    return renderPandocTable(parse(markdown).tables[0].table, (element, { source }) => {
        element.textContent = source;
    });
}

describe('Pandoc tables', () => {
    describe('recorded Pandoc output', () => {
        it('contains tables of every kind', () => {
            const kinds = readPandocTableCases().flatMap(({ markdown }) =>
                parse(markdown).tables.map(({ table }) => table.kind));

            expect(Array.from(new Set(kinds)).sort())
                .toEqual(['grid', 'multiline', 'pipe', 'simple']);
        });

        it.each(readPandocTableCases())('$name', ({ markdown, html }) => {
            expect(describeParsedTables(markdown)).toEqual(describeHtmlTables(html));
        });
    });

    describe('extensions', () => {
        it.each([
            ['pipeTables', PIPE, 'pipe'],
            ['simpleTables', SIMPLE, 'simple'],
            ['multilineTables', MULTILINE, 'multiline'],
            ['gridTables', GRID, 'grid']
        ] as const)('reads a table only while %s is enabled', (option, markdown, kind) => {
            expect(parse(markdown).tables.map(({ table }) => table.kind)).toEqual([kind]);
            expect(parse(markdown, { [option]: false }).tables
                .filter(({ table }) => table.kind === kind)).toEqual([]);
        });

        it('leaves a caption outside the table while captions are disabled', () => {
            const markdown = `${PIPE}\n\n: Caption`;

            expect(parse(markdown).tables[0].table).toMatchObject({
                endLine: 4,
                gridEndLine: 2,
                caption: { source: 'Caption' }
            });
            expect(parse(markdown, { tableCaptions: false }).tables[0].table)
                .toMatchObject({ endLine: 2, caption: null });
        });

        it('keeps attributes as caption text while they are disabled', () => {
            const markdown = `${PIPE}\n\n: Caption {#id .class}`;

            expect(parse(markdown).tables[0].table.caption)
                .toMatchObject({ source: 'Caption', attributes: { id: 'id', classes: ['class'] } });
            expect(parse(markdown, { tableAttributes: false }).tables[0].table.caption)
                .toMatchObject({ source: 'Caption {#id .class}', attributes: { id: '' } });
        });
    });

    describe('source positions', () => {
        it.each([
            ['pipe', `Text\n\n${PIPE}`, { line: 4, column: 6 }],
            ['simple', `Text\n\n${SIMPLE}`, { line: 4, column: 4 }],
            ['grid', `Text\n\n${GRID}`, { line: 5, column: 6 }],
            ['quoted pipe', `> ${PIPE.replace(/\n/g, '\n> ')}`, { line: 2, column: 8 }],
            ['listed pipe', `- item\n\n  ${PIPE.replace(/\n/g, '\n  ')}`, { line: 4, column: 8 }]
        ])('locates the cells of a %s table in the document', (_name, markdown, position) => {
            const { table } = parse(markdown).tables[0];

            expect(table.body[0][1]).toMatchObject({ source: '2', positions: [position] });
        });

        it('describes the containers around a table', () => {
            const markdown = `::: note\n> ${PIPE.replace(/\n/g, '\n> ')}\n:::`;

            expect(parse(markdown).tables[0])
                .toMatchObject({ containerColumns: 2, quoteDepth: 1, fencedDivDepth: 1 });
        });
    });

    describe('document structure', () => {
        it.each([
            ['a fenced code block', `\`\`\`\n${PIPE}\n\`\`\``],
            ['indented code', `    ${PIPE.replace(/\n/g, '\n    ')}`],
            ['an HTML comment', `<!--\n${PIPE}\n-->`],
            ['a paragraph', `Text\n${PIPE}`],
            ['front matter', '---\ntitle: x\n---']
        ])('does not read tables in %s', (_name, markdown) => {
            expect(parse(markdown).tables).toEqual([]);
        });

        it('collects link definitions and footnote labels', () => {
            const { linkDefinitions, noteLabels } =
                parse(`${PIPE}\n\n[ref]: https://example.com\n\n[^note]: Text`);

            expect(linkDefinitions).toEqual(['[ref]: https://example.com']);
            expect(Array.from(noteLabels)).toEqual(['note']);
        });
    });

    it('never applies event handler attributes', () => {
        const table = renderFirst(`${PIPE}\n\n: Caption {onclick="run()" width=3 foo=bar}`);

        expect(table.getAttributeNames().sort()).toEqual(['data-foo', 'width']);
    });
});
