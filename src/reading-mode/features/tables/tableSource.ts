import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockOptions, PandocNote } from '../../../shared/tables/blockWalker';
import type { DocumentTable, TableDocument } from '../../../shared/tables/documentTables';

import { createNoteCounter, parseTableDocument } from '../../../shared/tables/documentTables';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { createDocumentCache } from '../../utils/documentCache';
import {
    PandocDefinitionListBlock,
    findPandocDefinitionListBlocks
} from '../definition-lists/sourceParser';

/** Lines to render in place of Obsidian: a table, or a definition list. */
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

/**
 * Parse the source of a note without sections. What Obsidian makes of its definitions does not
 * tell which text belongs to them, so that they are rendered in its place like tables.
 */
export function getStaticSource(text: string, config: ProcessorConfig): TableSource {
    const source = getTableSource(text, config);
    const definitions = getDefinitionBlocks(source, config);
    return definitions.length === 0
        ? source
        : { ...source, blocks: mergeBlocks(source.blocks, definitions) };
}

/** Whether any kind of table is enabled. */
export function hasTableSyntax(config: ProcessorConfig): boolean {
    const { pipeTables, simpleTables, multilineTables, gridTables } = createTableOptions(config);
    return Boolean(pipeTables || simpleTables || multilineTables || gridTables);
}

/** Parse a source text, which the sections of a document share. */
export const getTableSource = createDocumentCache(createTableSource);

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
    const definitions = definitionTables.length > 0
        ? getDefinitionBlocks({ text, lines }, config, block => definitionTables.some(({ table }) =>
            table.startLine >= block.startLine && table.endLine <= block.endLine))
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
        blocks: mergeBlocks(tables, definitions),
        notes: Array.from(notes),
        countPrecedingNotes: createNoteCounter(lines, document)
    };
}

/** Add blocks to others, unless they have the same lines. */
function mergeBlocks(blocks: readonly TableBlock[], added: readonly TableBlock[]): TableBlock[] {
    return [...blocks, ...added.filter(({ startLine, endLine }) => !blocks.some(block =>
        block.startLine <= endLine && block.endLine >= startLine))]
        .sort((left, right) => left.startLine - right.startLine);
}

/** Lists in quotes and list items are left to the definition list processor. */
function getDefinitionBlocks(
    { text, lines }: Pick<TableSource, 'text' | 'lines'>,
    config: ProcessorConfig,
    isNeeded: (block: PandocDefinitionListBlock) => boolean = () => true
): TableBlock[] {
    if (config.enableDefinitionLists === false) {
        return [];
    }
    return findPandocDefinitionListBlocks(text, config)
        .filter(block => !block.joinsLazyContainer &&
            block.nativeListParentIndex === undefined &&
            block.termContainerDepth === 0 && block.definitionContainerDepth === 0 &&
            isNeeded(block))
        .map(definitions => {
            let endLine = Math.min(definitions.endLine, lines.length - 1);
            while (endLine > definitions.startLine && lines[endLine].trim() === '') {
                endLine--;
            }
            return { startLine: definitions.startLine, endLine, offset: 0, content: { definitions } };
        });
}
