import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockOptions, PandocNote } from '../../../shared/tables/blockWalker';
import type { TableDocument } from '../../../shared/tables/documentTables';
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
        config.enableFencedDivs || config.enableDefinitionLists ||
        config.enableHashAutoNumber || config.enableFancyLists ||
        config.enableExampleLists;
}

/** Parse a source text, which the sections of a document share. */
export const getTableSource = createDocumentCache((text: string, config: ProcessorConfig) =>
    createTableSource({ text, firstLine: 0, inList: false }, config, true));

/** Parse a part of a document, whose content can refer to the rest of it. */
export function createFragmentSource(
    part: SourcePart,
    { document: { linkDefinitions, noteLabels }, documentText }: TableSource,
    config: ProcessorConfig
): TableSource {
    const source = createTableSource(part, config, false, documentText);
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
    isNote: boolean,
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
            lineStart: table.startLine,
            lineEnd: table.endLine,
            offset: table.contained.offsets[0],
            content: { table }
        }));
    const { blocks, notes } = findSourceBlocks(part, options, config, isNote, {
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
