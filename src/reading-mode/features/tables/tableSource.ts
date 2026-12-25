import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockOptions, PandocNote } from '../../../shared/tables/blockWalker';
import type { TableDocument } from '../../../shared/tables/documentTables';
import type { SourceBlock, SourcePart } from './sourceBlocks';

import { createNoteCounter, parseTableDocument } from '../../../shared/tables/documentTables';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { createDocumentCache } from '../../utils/documentCache';
import { readDocumentExamples } from '../example-lists/exampleNumbering';
import { rewriteForObsidian } from '../native-lists/obsidianSource';
import { findSourceBlocks, selectOuterBlocks } from './sourceBlocks';

/** A source text with its tables and other blocks, as needed to render any of them. */
export interface TableSource {
    /** The text as Obsidian needs it, see `rewriteForObsidian()`. */
    text: string;
    /** The document which the text is a part of, and the line of its first one there. */
    documentText: string;
    firstLine: number;
    /** Whether the text is the whole document. */
    isNote: boolean;
    /** Its lines, without those of footnotes which Obsidian takes for blocks after them. */
    lines: string[];
    options: PandocBlockOptions;
    document: TableDocument;
    blocks: SourceBlock[];
    /** Footnotes which are rendered again at the end of the document, as they have blocks in them. */
    notes: PandocNote[];
    /** Counts the footnote references before the table which starts at a line. */
    countPrecedingNotes: (startLine: number) => number;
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
    const { firstLine, inList } = part;
    const options = createTableOptions(config);
    options.listsInterruptParagraphs ||= inList;
    const context = {
        inList,
        firstExample: readDocumentExamples(documentText, config).getFirstBefore(part.text.split('\n'), firstLine)
    };
    const { text, changedBlocks, changedNotes, strayNoteLines } =
        rewriteForObsidian(part.text, options, context);
    const lines = text.split('\n');
    const document = parseTableDocument(lines, options);
    const tables = document.tables
        .filter(({ inDefinition, note }) => !inDefinition && !note)
        .map((table): SourceBlock => ({
            lineStart: table.startLine,
            lineEnd: table.endLine,
            offset: table.contained.offsets[0],
            content: { table }
        }));
    const rewritten = [...changedBlocks, ...strayNoteLines].map((range): SourceBlock =>
        ({ ...range, offset: 0, content: { rewritten: [] } }));
    const { blocks, notes } = findSourceBlocks({ ...part, text }, options, config, isNote, context);
    const shownNotes = [
        ...document.tables.flatMap(({ note }) => note ?? []),
        ...notes,
        ...document.notes.filter(({ line }) => changedNotes.has(line))
    ];
    const shownLines = [...lines];
    strayNoteLines.forEach(({ lineStart, lineEnd }) => shownLines.fill('', lineStart, lineEnd + 1));
    return {
        text,
        documentText,
        firstLine,
        isNote,
        lines: shownLines,
        options,
        document,
        blocks: selectOuterBlocks([...tables, ...blocks, ...rewritten]),
        notes: Array.from(new Map(shownNotes.map(note => [note.line, note])).values()),
        countPrecedingNotes: createNoteCounter(lines, document)
    };
}
