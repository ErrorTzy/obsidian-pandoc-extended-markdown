import { readFileSync } from 'fs';
import { join } from 'path';

import { EditorState } from '@codemirror/state';

import type { PandocBlockOptions } from '../../src/shared/blocks/blockWalker';
import type { DocumentTable } from '../../src/shared/document/documentTables';

import { createBlockOptions } from '../../src/shared/blocks/blockOptions';
import { DEFAULT_SETTINGS } from '../../src/shared/types/settingsTypes';
import { TableSourceMap } from '../../src/live-preview/tables/tableSourceMap';
import { renderPandocTable } from '../../src/shared/rendering/tableRenderer';
import { parseTableDocument } from '../../src/shared/document/documentTables';
import { PandocTableEditor } from '../../src/shared/tables/editing/tableEditor';

export interface PandocTableCase {
    name: string;
    markdown: string;
    /** Tables in Pandoc's HTML output, or an empty string if there are none. */
    html: string;
}

/** Reads all tables, with the extensions which Pandoc has turned on by default. */
export const ALL_TABLE_OPTIONS: PandocBlockOptions = createBlockOptions({
    ...DEFAULT_SETTINGS,
    enableListsWithoutPrecedingBlankline: false
});

/** Read documents with the tables which Pandoc made of them. */
export function readPandocTableCases(): PandocTableCase[] {
    const text = readFileSync(join(__dirname, 'pandocTables.txt'), 'utf8');
    return Array.from(
        text.matchAll(/^%%% (.+)\n([\s\S]*?)\n%%%\n([\s\S]*?)(?=^%%% |(?![\s\S]))/gm),
        ([, name, markdown, html]) => ({ name, markdown, html })
    );
}

/** Locate a table of a document, along with an editor for its cells. */
export function openTable(
    markdown: string,
    index = 0
): { located: DocumentTable; editor: PandocTableEditor; map: TableSourceMap } {
    const located = parseTableDocument(markdown.split('\n'), ALL_TABLE_OPTIONS).tables[index];
    const { texts, context } = located.contained;
    const editor = PandocTableEditor.create(texts, ALL_TABLE_OPTIONS, context);
    if (!editor) {
        throw new Error('The table cannot be edited.');
    }
    const { doc } = EditorState.create({ doc: markdown });
    return {
        located,
        editor,
        map: new TableSourceMap(doc, located.startLine + 1, located.contained)
    };
}

/** Replace the lines of a table in its document, as an edit of a cell does. */
export function replaceTableLines(markdown: string, map: TableSourceMap, lines: string[]): string {
    const { changes } = map.createEdit(lines);
    return changes
        ? markdown.slice(0, changes.from) + changes.insert + markdown.slice(changes.to)
        : markdown;
}

/** Describe this plugin's tables, with cell source in place of rendered content. */
export function describeParsedTables(
    markdown: string,
    options: PandocBlockOptions = ALL_TABLE_OPTIONS
): string[] {
    return parseTableDocument(markdown.split('\n'), options).tables.map(({ table }) =>
        describeTable(renderPandocTable(table, (element, { source }) => {
            element.textContent = source;
        })));
}

/** Describe the outermost tables of an HTML document. */
export function describeHtmlTables(html: string): string[] {
    const document = new DOMParser().parseFromString(html, 'text/html');
    return Array.from(document.querySelectorAll('table'))
        .filter(table => !table.parentElement?.closest('table'))
        .map(describeTable);
}

/**
 * List the structure, attributes, and text of a table. Punctuation is left out,
 * as it may be markup in the source of a cell and absent from rendered content.
 */
function describeTable(table: HTMLTableElement): string {
    const lines = [`table[${describeAttributes(table)}]`];
    Array.from(table.children).forEach(child => {
        if (child.tagName === 'CAPTION') {
            lines.push(`caption: ${describeText(child)}`);
        } else if (child.tagName === 'COLGROUP') {
            lines.push(`columns: ${Array.from(child.children).map(describeAttributes).join(' | ')}`);
        } else {
            Array.from(child.children).forEach(row => {
                const cells = Array.from(row.children).map(cell =>
                    `${cell.tagName}[${describeAttributes(cell)}] ${describeText(cell)}`);
                lines.push(`${child.tagName}: ${cells.join(' | ')}`);
            });
        }
    });
    return lines.join('\n');
}

function describeAttributes(element: Element): string {
    return Array.from(element.attributes).map(({ name, value }) =>
        `${name}=${name === 'style' ? value.replace(/\s+/g, '').replace(/;$/, '') : value}`
    ).join(' ');
}

function describeText(element: Element): string {
    return (element.textContent ?? '').replace(/[^\p{L}\p{N}]+/gu, '');
}
