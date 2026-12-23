import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockOptions, PandocNote } from '../../../shared/tables/blockWalker';
import type { DocumentTable, TableDocument } from '../../../shared/tables/documentTables';

import { createNoteCounter, parseTableDocument } from '../../../shared/tables/documentTables';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import {
    PandocDefinitionListBlock,
    findPandocDefinitionListBlocks
} from '../definition-lists/sourceParser';

/** Lines to render in place of Obsidian: a table, or a definition list with tables. */
export interface TableBlock {
    startLine: number;
    endLine: number;
    /** Columns of container markup or indentation before the block. */
    offset: number;
    content: { table: DocumentTable } | { definitions: PandocDefinitionListBlock };
}

/** A source text with its tables, as needed to render any of them. */
export interface TableSource {
    text: string;
    lines: string[];
    options: PandocBlockOptions;
    document: TableDocument;
    blocks: TableBlock[];
    /** Footnotes with tables, which are rendered at the end of the document. */
    notes: PandocNote[];
    /** Counts the footnote references before the table which starts at a line. */
    countPrecedingNotes: (startLine: number) => number;
}

const CACHE_SIZE = 4;
const cache: Array<{ configKey: string; source: TableSource }> = [];

/** Whether any kind of table is enabled. */
export function hasTableSyntax(config: ProcessorConfig): boolean {
    const { pipeTables, simpleTables, multilineTables, gridTables } = createTableOptions(config);
    return Boolean(pipeTables || simpleTables || multilineTables || gridTables);
}

/** Parse a source text, which the sections of a document share. */
export function getTableSource(text: string, config: ProcessorConfig): TableSource {
    const configKey = JSON.stringify(config);
    const index = cache.findIndex(entry =>
        entry.source.text === text && entry.configKey === configKey);
    const [entry] = index < 0
        ? [{ configKey, source: createTableSource(text, config) }]
        : cache.splice(index, 1);
    cache.unshift(entry);
    cache.length = Math.min(cache.length, CACHE_SIZE);
    return entry.source;
}

/** Parse a part of a document, whose content can refer to the rest of it. */
export function createFragmentSource(
    fragment: string,
    { document: { linkDefinitions, noteLabels } }: TableSource,
    config: ProcessorConfig
): TableSource {
    const source = createTableSource(fragment, config);
    const document = { ...source.document, linkDefinitions, noteLabels };
    return {
        ...source,
        document,
        countPrecedingNotes: createNoteCounter(source.lines, document)
    };
}

function createTableSource(text: string, config: ProcessorConfig): TableSource {
    const lines = text.split('\n');
    const options = createTableOptions(config);
    const document = parseTableDocument(lines, options);
    const definitionTables = document.tables.filter(({ inDefinition, note }) =>
        inDefinition && !note);
    const definitions = definitionTables.length > 0 && config.enableDefinitionLists !== false
        ? getDefinitionBlocks(text, lines, definitionTables, config)
        : [];
    const tables = document.tables
        .filter(({ inDefinition, note }) => !inDefinition && !note)
        .map((table): TableBlock => ({
            startLine: table.table.startLine,
            endLine: table.table.endLine,
            offset: table.contained.offsets[0],
            content: { table }
        }));
    const notes = new Set(document.tables.flatMap(({ note }) => note ? [note] : []));
    return {
        text,
        lines,
        options,
        document,
        blocks: [...tables, ...definitions.filter(block => !tables.some(table =>
            table.startLine <= block.endLine && table.endLine >= block.startLine))]
            .sort((left, right) => left.startLine - right.startLine),
        notes: Array.from(notes),
        countPrecedingNotes: createNoteCounter(lines, document)
    };
}

/** Lists in quotes and list items are left to the definition list processor. */
function getDefinitionBlocks(
    text: string,
    lines: readonly string[],
    tables: readonly DocumentTable[],
    config: ProcessorConfig
): TableBlock[] {
    return findPandocDefinitionListBlocks(text, config)
        .filter(block => !block.joinsLazyContainer &&
            block.nativeListParentIndex === undefined &&
            block.termContainerDepth === 0 && block.definitionContainerDepth === 0 &&
            tables.some(({ table }) =>
                table.startLine >= block.startLine && table.endLine <= block.endLine))
        .map(definitions => {
            let endLine = Math.min(definitions.endLine, lines.length - 1);
            while (endLine > definitions.startLine && lines[endLine].trim() === '') {
                endLine--;
            }
            return { startLine: definitions.startLine, endLine, offset: 0, content: { definitions } };
        });
}
