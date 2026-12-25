import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockOptions, PandocNote } from '../../../shared/tables/blockWalker';
import type { TableDocument } from '../../../shared/tables/documentTables';
import type { SourceKind } from '../extended-lists/sourceLists';
import type { SourceBlock, SourcePart } from './sourceBlocks';

import { createNoteCounter, parseTableDocument } from '../../../shared/tables/documentTables';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { createDocumentCache } from '../../utils/documentCache';
import { readDocumentExamples } from '../example-lists/exampleNumbering';
import { findSourceBlocks, selectOuterBlocks } from './sourceBlocks';

/** A source text with its tables and other blocks, as needed to render any of them. */
export interface TableSource {
    text: string;
    /** The document which the text is a part of, and the line of its first one there. */
    documentText: string;
    firstLine: number;
    lines: string[];
    options: PandocBlockOptions;
    document: TableDocument;
    blocks: SourceBlock[];
    /** Footnotes with blocks, which are rendered at the end of the document. */
    notes: PandocNote[];
    /** Counts the footnote references before the table which starts at a line. */
    countPrecedingNotes: (startLine: number) => number;
}

/** Whether any syntax is enabled which can only be rendered from its source. */
export function hasBlockSyntax(config: ProcessorConfig): boolean {
    const { pipeTables, simpleTables, multilineTables, gridTables } = createTableOptions(config);
    return Boolean(pipeTables || simpleTables || multilineTables || gridTables) ||
        config.enableFencedDivs !== false || config.enableDefinitionLists !== false ||
        config.enableHashAutoNumber !== false || config.enableFancyLists !== false ||
        config.enableExampleLists !== false;
}

/** Parse a source text, which the sections of a document share. */
export const getTableSource = createDocumentCache((text: string, config: ProcessorConfig) =>
    createTableSource({ text, firstLine: 0, inList: false }, config, 'sections'));

/**
 * Parse the source of a note without sections. What Obsidian makes of its definitions does not
 * tell which text belongs to them, so that they are rendered in its place like tables.
 */
export function getStaticSource(text: string, config: ProcessorConfig): TableSource {
    return createTableSource({ text, firstLine: 0, inList: false }, config, 'static');
}

/** Parse a part of a document, whose content can refer to the rest of it. */
export function createFragmentSource(
    part: SourcePart,
    { document: { linkDefinitions, noteLabels }, documentText }: TableSource,
    config: ProcessorConfig
): TableSource {
    const source = createTableSource(part, config, 'part', documentText);
    const document = { ...source.document, linkDefinitions, noteLabels };
    return {
        ...source,
        document,
        countPrecedingNotes: createNoteCounter(source.lines, document)
    };
}

function createTableSource(
    part: SourcePart,
    config: ProcessorConfig,
    kind: SourceKind,
    documentText = part.text
): TableSource {
    const { text, firstLine, inList } = part;
    const lines = text.split('\n');
    const options = createTableOptions(config);
    options.listsInterruptParagraphs ||= inList;
    const document = parseTableDocument(lines, options);
    const tables = document.tables
        .filter(({ inDefinition, note }) => !inDefinition && !note)
        .map((table): SourceBlock => ({
            startLine: table.table.startLine,
            endLine: table.table.endLine,
            offset: table.contained.offsets[0],
            content: { table }
        }));
    const { blocks, notes } = findSourceBlocks(part, options, config, {
        kind,
        includesDivs: kind === 'part',
        // Obsidian splits a definition with a table into sections which its processor cannot tell.
        includesDefinitions: (startLine, endLine) => kind !== 'sections' ||
            document.tables.some(({ inDefinition, table }) =>
                inDefinition && table.startLine >= startLine && table.endLine <= endLine)
    }, {
        inList,
        firstExample: readDocumentExamples(documentText, config).getFirstBefore(lines, firstLine)
    });
    return {
        text,
        documentText,
        firstLine,
        lines,
        options,
        document,
        blocks: selectOuterBlocks([...tables, ...blocks]),
        notes: Array.from(new Map([...document.tables.flatMap(({ note }) => note ?? []), ...notes]
            .map(note => [note.line, note])).values()),
        countPrecedingNotes: createNoteCounter(lines, document)
    };
}
