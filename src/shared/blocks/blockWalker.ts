/**
 * Walks the block structure of a Markdown document in the order used by Pandoc's
 * reader, descending into quotes, lists, definitions, and footnotes. Tables are
 * only recognized at the start of a block, so finding them requires this context.
 */
import type {
    PandocTable,
    PandocTableOptions,
    PandocTableParseContext
} from '../tables/types';

import { LineSearch } from './lineSearch';
import { getRawHtmlBlockEndIndex, isHtmlBlockBoundary } from './htmlBlocks';
import type { FirstExample, OpenOrderedList } from '../lists/pandocOrderedLists';
import { isPandocThematicBreak, parsePandocListMarker } from '../lists/pandocListMarkers';
import {
    canStartNestedList,
    continuesOrderedList,
    readOrderedListMarker
} from '../lists/pandocOrderedLists';
import { getRawTexCommandBlockEndIndex, getRawTexEnvironmentEndIndex } from './rawTexBlocks';
import { getReferenceDefinitionEndIndex } from './referenceDefinitions';
import { getFencedCodeEnd } from './fencedCode';
import { getParagraphEndLine, interruptsParagraph } from './paragraphEnd';
import {
    isBlankLine,
    isFencedDivEnd,
    isListStart,
    skipBlankLines
} from './sourceLines';
import { parsePandocTable } from '../tables/tableParser';

/** What decides how blocks are read. */
export interface PandocReaderOptions extends PandocTableOptions {
    /** Mirrors `lists_without_preceding_blankline`; always in effect within lists. */
    listsInterruptParagraphs: boolean;
    /** Recognizes fenced div openings, including any enabled shorthand. */
    isFencedDivOpening: (line: string) => boolean;
}

/**
 * Also tells which blocks the plugin shows. The walker reports them all, as the text around them
 * is read in the same way, so that whoever shows them has to check this.
 */
export interface PandocBlockOptions extends PandocReaderOptions {
    definitionLists: boolean;
    /** List items with a `#`. */
    hashLists: boolean;
    fencedDivs: boolean;
}

/** One line of a container, with its container prefix removed. */
export interface PandocContainerLine {
    text: string;
    line: number;
    offset: number;
}

/** A footnote definition, whose text is without label and indentation. */
export interface PandocNote {
    label: string;
    text: string;
    /** The line of the label. */
    line: number;
}

export interface PandocBlockContainer {
    lines: PandocContainerLine[];
    texts: string[];
    /** The number of containers around the blocks, except fenced divs. */
    depth: number;
    /**
     * The number of open fenced divs, including those around the container. This and `openDivCount`
     * change while the container is read, so a visitor cannot rely on them after its call.
     */
    fencedDivDepth: number;
    /** The number of open fenced divs which start in the container, as no other ones can end there. */
    openDivCount: number;
    inList: boolean;
    quoteDepth: number;
    inDefinition: boolean;
    /** The footnote which contains the blocks. */
    note: PandocNote | null;
    /** List items end without the blank line which closes a trailing caption. */
    endsWithBlankLine: boolean;
}

/** What a block is. A `definition` is a term with all of its definitions. */
export type PandocBlockKind = 'paragraph' | 'definition' | 'code' | 'quote' | 'note' | 'other';

type BlockReader = (container: PandocBlockContainer, index: number) => number | null;

const ATX_HEADING = /^#{1,6}(?: |$)/;
const SETEXT_UNDERLINE = /^(?:=+|-+) *$/;
const METADATA_MAPPING = /^(?:#.*|[^\s:#][^:]*:(?: .*)?)$/;
const QUOTE_PREFIX = /^ {0,3}> ?/;
const NOTE_PREFIX = /^ {0,3}\[\^[^\s^[\]]+\]:/;
const HTML_DIV = /^ {0,3}<\/?div\b/i;
/** Tags after which Pandoc also reads the spaces on the next line. */
const SPACE_AFTER = /^ {0,3}<(?:\?|(?!div\b)[a-z])/i;
const LINE_BLOCK = /^\|(?: |$)/;
const LINE_BLOCK_CONTINUATION = /^ +\S/;
const INDENTED_CODE = /^ {4}/;
const EXAMPLE_MARKER = /^ {0,3}\(?@/;
const CONTINUATION_COLUMNS = 4;
/** Corrupted files can have containers whose nesting would exceed the call stack. */
export const MAX_CONTAINER_DEPTH = 100;

/** Receives blocks as container-relative, inclusive line index ranges. */
export interface PandocBlockVisitor {
    /** Receives every block in the order of their ends, so that a container comes after its blocks. */
    onBlock?(container: PandocBlockContainer, start: number, end: number, kind: PandocBlockKind): void;
    onTable?(container: PandocBlockContainer, table: PandocTable): void;
    onParagraph?(container: PandocBlockContainer, start: number, end: number): void;
    /** Receives every run of inline content: paragraphs, headings, terms, and verse lines. */
    onInlines?(container: PandocBlockContainer, start: number, end: number): void;
    /** Receives the lines of a tag which starts a block, and any text between tags on them. */
    onHtml?(container: PandocBlockContainer, start: number, end: number): void;
    onReference?(container: PandocBlockContainer, start: number, end: number): void;
    /** Receives a footnote before the blocks inside, also if there are none. */
    onNote?(note: PandocNote): void;
    /**
     * Receives the lines of a list item or definition before the blocks inside, which `item` has.
     * An item of an ordered list can continue the last one of its container.
     */
    onListItem?(
        container: PandocBlockContainer,
        start: number,
        end: number,
        item: PandocBlockContainer,
        continuesList: boolean
    ): void;
    /**
     * Receives a line which starts a fenced div, or ends the innermost one of its container. The
     * container still has the numbers of open divs before that line.
     */
    onFencedDiv?(container: PandocBlockContainer, index: number, isOpening: boolean): void;
}

/** Container state which affects how the blocks inside are read. */
export interface PandocContainerContext extends Pick<PandocBlockContainer, 'fencedDivDepth' | 'inList'> {
    /**
     * The first example before the blocks. If its label is null, the walker sets it to that of the
     * first one in them, so that the same object can be passed on to the next blocks.
     */
    firstExample?: FirstExample;
}

export function walkPandocBlocks(
    lines: PandocContainerLine[],
    options: PandocReaderOptions,
    visitor: PandocBlockVisitor,
    { firstExample, ...context }: Partial<PandocContainerContext> = {}
): void {
    new PandocBlockWalker(options, visitor, firstExample).walk({ ...createContainer([...lines]), ...context });
}

class PandocBlockWalker {
    /** The last ordered list of each container. */
    private readonly orderedLists = new WeakMap<PandocBlockContainer, OpenOrderedList>();
    /** The first line with text after the last definition in each container. */
    private readonly definitionEnds = new WeakMap<PandocBlockContainer, number>();
    /**
     * In the order of `block` in Pandoc's Markdown reader, as a line can be the start of several
     * blocks: a bullet precedes a table, a number follows it. A `<div>` precedes a fenced one, and
     * other HTML follows headings, which is why `readHtml` is here twice.
     */
    private readonly blockReaders: Array<{ kind?: PandocBlockKind; read: BlockReader }> = [
        // Any line can be the next term of a definition list.
        { kind: 'definition', read: (container, index) => this.definitionEnds.get(container) === index
            ? this.readDefinition(container, index)
            : null },
        { kind: 'code', read: (container, index) => this.readFencedCode(container, index) },
        { read: (container, index) => this.readMetadata(container, index) },
        { read: (container, index) => this.readListItem(container, index, 'bullet') },
        { read: (container, index) => HTML_DIV.test(container.texts[index])
            ? this.readHtml(container, index)
            : null },
        { read: (container, index) => this.readFencedDivBoundary(container, index) },
        { read: (container, index) => this.readHeading(container, index) },
        { read: (container, index) => this.readHtml(container, index) },
        { read: (container, index) => this.readTable(container, index) },
        { kind: 'code', read: (container, index) => this.readIndentedCode(container, index) },
        { read: (container, index) => this.readRawTex(container, index) },
        { read: (container, index) => this.readLineBlock(container, index) },
        { kind: 'quote', read: (container, index) => this.readQuote(container, index) },
        { read: (container, index) => isPandocThematicBreak(container.texts[index]) ? index + 1 : null },
        { read: (container, index) => this.readListItem(container, index, 'ordered') },
        { kind: 'definition', read: (container, index) => this.readDefinition(container, index) },
        { kind: 'note', read: (container, index) => this.readNote(container, index) },
        { read: (container, index) => this.readReference(container, index) }
    ];

    constructor(
        private readonly options: PandocReaderOptions,
        private readonly visitor: PandocBlockVisitor,
        private readonly firstExample: FirstExample = { label: null }
    ) {}

    walk(container: PandocBlockContainer): void {
        if (container.depth > MAX_CONTAINER_DEPTH) {
            return;
        }
        let index = 0;
        while (index < container.lines.length) {
            index = isBlankLine(container.texts[index])
                ? index + 1
                : this.readBlock(container, index);
        }
    }

    private readBlock(container: PandocBlockContainer, index: number): number {
        for (const { kind = 'other', read } of this.blockReaders) {
            const next = read(container, index);
            if (next !== null) {
                this.visitor.onBlock?.(container, index, next - 1, kind);
                return next;
            }
        }
        const end = this.getParagraphEnd(container, index);
        this.visitor.onParagraph?.(container, index, end - 1);
        this.visitor.onInlines?.(container, index, end - 1);
        this.visitor.onBlock?.(container, index, end - 1, 'paragraph');
        return end;
    }

    /** Block-level HTML cannot occur within a paragraph, so it always ends one. */
    private getParagraphEnd(container: PandocBlockContainer, index: number): number {
        const { texts } = container;
        const end = getParagraphEndLine(texts, index, this.getContext(container)) + 1;
        for (let line = index + 1; line < end; line++) {
            if (isHtmlBlockBoundary(texts[line])) {
                return line;
            }
        }
        return end;
    }

    private getContext(container: PandocBlockContainer): PandocTableParseContext {
        return {
            options: this.options,
            inFencedDiv: container.fencedDivDepth > 0,
            listsInterruptParagraphs: container.inList ||
                this.options.listsInterruptParagraphs,
            inList: container.inList,
            endsWithBlankLine: container.endsWithBlankLine
        };
    }

    private readTable(container: PandocBlockContainer, index: number): number | null {
        const table = parsePandocTable(container.texts, index, this.getContext(container));
        if (!table) {
            return null;
        }
        this.visitor.onTable?.(container, table);
        return table.endLine + 1;
    }

    private readFencedCode(container: PandocBlockContainer, index: number): number | null {
        const closing = getFencedCodeEnd(container.texts, index);
        return closing === null ? null : closing + 1;
    }

    private readMetadata(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        if (texts[index].trimEnd() !== '---' || !METADATA_MAPPING.test(texts[index + 1] ?? '')) {
            return null;
        }
        for (let line = index + 1; line < texts.length; line++) {
            if (/^(?:---|\.\.\.) *$/.test(texts[line])) {
                return line + 1;
            }
        }
        return null;
    }

    private readFencedDivBoundary(container: PandocBlockContainer, index: number): number | null {
        const line = container.texts[index];
        if (container.openDivCount > 0 && isFencedDivEnd(line)) {
            this.visitor.onFencedDiv?.(container, index, false);
            container.openDivCount--;
            container.fencedDivDepth--;
            return index + 1;
        }
        if (line.startsWith(':::') && this.options.isFencedDivOpening(line)) {
            this.visitor.onFencedDiv?.(container, index, true);
            container.openDivCount++;
            container.fencedDivDepth++;
            return index + 1;
        }
        return null;
    }

    private readHeading(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        // Pandoc tries setext first, so `# Title` can itself be underlined.
        const isSetext = SETEXT_UNDERLINE.test(texts[index + 1] ?? '');
        if (!isSetext && !ATX_HEADING.test(texts[index])) {
            return null;
        }
        this.visitor.onInlines?.(container, index, index);
        return index + (isSetext ? 2 : 1);
    }

    private readHtml(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        const line = texts[index];
        if (!/^ {0,3}</.test(line)) {
            return null;
        }
        const rawEnd = getRawHtmlBlockEndIndex(texts, index);
        if (rawEnd !== null) {
            return SPACE_AFTER.test(line) ? this.removeIndentation(container, rawEnd + 1) : rawEnd + 1;
        }
        if (!isHtmlBlockBoundary(line)) {
            return null;
        }
        const end = LineSearch.of(texts).find('tag end', index, text =>
            isBlankLine(text) || text.includes('>'));
        // A tag followed by text on its own line continues as a paragraph.
        if (end < 0 || !/>\s*$/.test(texts[end])) {
            return null;
        }
        this.visitor.onHtml?.(container, index, end);
        return SPACE_AFTER.test(line) ? this.removeIndentation(container, end + 1) : end + 1;
    }

    /** Remove the indentation of a line, which is part of the block before it. */
    private removeIndentation({ lines, texts }: PandocBlockContainer, index: number): number {
        if (!isBlankLine(texts[index])) {
            lines[index] = stripColumns(lines[index], getIndentation(texts[index]));
            texts[index] = lines[index].text;
        }
        return index;
    }

    private readIndentedCode(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        if (!INDENTED_CODE.test(texts[index])) {
            return null;
        }
        let end = index + 1;
        for (let line = end; line < texts.length; line++) {
            if (isBlankLine(texts[line])) {
                continue;
            }
            if (!INDENTED_CODE.test(texts[line])) {
                break;
            }
            end = line + 1;
        }
        return end;
    }

    private readRawTex(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        if (!/^ {0,3}\\/.test(texts[index])) {
            return null;
        }
        const environmentEnd = getRawTexEnvironmentEndIndex(texts, index);
        if (environmentEnd !== null) {
            return environmentEnd + 1;
        }
        const commandEnd = getRawTexCommandBlockEndIndex(texts, index);
        return commandEnd === null ? null : this.removeIndentation(container, commandEnd + 1);
    }

    private readLineBlock(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        if (!LINE_BLOCK.test(texts[index])) {
            return null;
        }
        let start = index;
        let end = index + 1;
        for (; end < texts.length; end++) {
            const startsLine = LINE_BLOCK.test(texts[end]);
            if (!startsLine && !LINE_BLOCK_CONTINUATION.test(texts[end])) {
                break;
            }
            if (startsLine) {
                this.visitor.onInlines?.(container, start, end - 1);
                start = end;
            }
        }
        this.visitor.onInlines?.(container, start, end - 1);
        return end;
    }

    private readQuote(container: PandocBlockContainer, index: number): number | null {
        const { texts, lines } = container;
        if (!QUOTE_PREFIX.test(texts[index])) {
            return null;
        }
        const context = this.getContext(container);
        const quoted: PandocContainerLine[] = [];
        let end = index;
        for (; end < texts.length; end++) {
            const prefix = texts[end].match(QUOTE_PREFIX)?.[0];
            if (prefix === undefined &&
                (isBlankLine(texts[end]) || interruptsParagraph(texts, end, context))) {
                break;
            }
            // Unmarked lines lazily continue the quote, without their indentation.
            quoted.push(stripColumns(lines[end], prefix?.length ?? getIndentation(texts[end])));
        }
        this.walk({
            ...createContainer(quoted, container),
            quoteDepth: container.quoteDepth + 1
        });
        return end;
    }

    private readListItem(
        container: PandocBlockContainer,
        index: number,
        kind: 'bullet' | 'ordered' | 'definition'
    ): number | null {
        const { texts, lines } = container;
        if (!isListStart(texts[index])) {
            return null;
        }
        const marker = parsePandocListMarker(texts[index], false);
        if (marker?.kind !== kind) {
            return null;
        }
        const list = kind === 'ordered' ? this.findOrderedList(container, index) : undefined;
        if (list === null) {
            return null;
        }
        const continuationColumns = EXAMPLE_MARKER.test(texts[index])
            ? CONTINUATION_COLUMNS
            : marker.contentIndentColumns;
        const end = getListItemEnd(container, index, continuationColumns);
        // A line with too little indentation belongs to the item with all of it kept.
        const itemLines = lines.slice(index, end).map((line, itemIndex) => {
            if (itemIndex === 0) {
                return stripColumns(line, marker.contentIndentColumns);
            }
            return stripColumns(
                line,
                getIndentation(line.text) >= continuationColumns ? continuationColumns : 0
            );
        });
        const item: PandocBlockContainer = {
            ...createContainer(itemLines, container),
            inList: true,
            inDefinition: container.inDefinition || kind === 'definition',
            endsWithBlankLine: end >= texts.length
                ? container.endsWithBlankLine
                : isBlankLine(texts[end - 1])
        };
        const continuesList = list !== undefined && this.orderedLists.get(container) === list;
        if (list) {
            list.nextLine = skipBlankLines(texts, end);
            this.orderedLists.set(container, list);
        }
        this.visitor.onListItem?.(container, index, end - 1, item, continuesList);
        this.walk(item);
        return end;
    }

    /** Get the list of an item, which can be a new one, or null if Pandoc has no list there. */
    private findOrderedList(container: PandocBlockContainer, index: number): OpenOrderedList | null {
        const marker = readOrderedListMarker(container.texts[index]);
        if (!marker) {
            return null;
        }
        const last = this.orderedLists.get(container);
        const continuesLast = continuesOrderedList(last, marker, index);
        if (!continuesLast && container.inList && !canStartNestedList(marker, this.firstExample)) {
            return null;
        }
        this.firstExample.label ??= marker.label;
        return last && continuesLast ? last : { first: marker, nextLine: index };
    }

    private readDefinition(container: PandocBlockContainer, index: number): number | null {
        const { texts } = container;
        const isFirstTerm = this.definitionEnds.get(container) !== index;
        let definition = skipBlankLines(texts, index + 1);
        // More than one blank line, or a caption of a table below, prevents a list, but does not end one.
        if (isFirstTerm && (definition > index + 2 || (
            definition === index + 2 && parsePandocTable(texts, definition, this.getContext(container))))) {
            return null;
        }
        if (definition >= texts.length || !isListStart(texts[definition]) ||
            parsePandocListMarker(texts[definition], false)?.kind !== 'definition') {
            return null;
        }

        this.visitor.onInlines?.(container, index, index);
        let end = definition;
        for (let next: number | null = definition; next !== null && next < texts.length;) {
            next = this.readListItem(container, next, 'definition');
            end = next ?? end;
        }
        this.definitionEnds.set(container, skipBlankLines(texts, end));
        return end === definition ? null : end;
    }

    private readNote(container: PandocBlockContainer, index: number): number | null {
        const { texts, lines } = container;
        const prefix = texts[index].match(NOTE_PREFIX)?.[0];
        if (prefix === undefined) {
            return null;
        }
        const label = prefix.trim().slice('[^'.length, -']:'.length);
        const noteLines = [stripColumns(lines[index], prefix.length)];
        let end = index + 1;
        for (; end < texts.length; end++) {
            const line = texts[end];
            const startsNote = NOTE_PREFIX.test(line);
            const endsDiv = container.fencedDivDepth > 0 && isFencedDivEnd(line);
            const isUnindentedBlock = isBlankLine(texts[end - 1]) && !INDENTED_CODE.test(line);
            if (!isBlankLine(line) && (startsNote || endsDiv || isUnindentedBlock)) {
                break;
            }
            noteLines.push(stripColumns(
                lines[end],
                INDENTED_CODE.test(line) ? CONTINUATION_COLUMNS : 0
            ));
        }
        const noteContainer = createContainer(noteLines, container);
        // Pandoc only accepts the fence of a div at the start of a line.
        const text = noteContainer.texts.join('\n').replace(/^ +(?! |:::)/, '');
        const note = { label, text, line: lines[index].line };
        this.visitor.onNote?.(note);
        this.walk({ ...noteContainer, note });
        return end;
    }

    private readReference(container: PandocBlockContainer, index: number): number | null {
        const end = getReferenceDefinitionEndIndex(container.texts, index);
        if (end === null) {
            return null;
        }
        this.visitor.onReference?.(container, index, end);
        return end + 1;
    }
}

function createContainer(lines: PandocContainerLine[], parent?: PandocBlockContainer): PandocBlockContainer {
    return {
        lines,
        texts: lines.map(line => line.text),
        depth: parent ? parent.depth + 1 : 0,
        fencedDivDepth: parent?.fencedDivDepth ?? 0,
        openDivCount: 0,
        inList: parent?.inList ?? false,
        quoteDepth: parent?.quoteDepth ?? 0,
        inDefinition: parent?.inDefinition ?? false,
        note: parent?.note ?? null,
        endsWithBlankLine: true
    };
}

function stripColumns(line: PandocContainerLine, columns: number): PandocContainerLine {
    return {
        text: line.text.slice(columns),
        line: line.line,
        offset: line.offset + Math.min(columns, line.text.length)
    };
}

/** Follow `rawListItem` and `listContinuation` to the end of one list item. */
function getListItemEnd(
    container: PandocBlockContainer,
    index: number,
    continuationColumns: number
): number {
    const { texts } = container;
    const endsDiv = (line: string): boolean =>
        container.fencedDivDepth > 0 && isFencedDivEnd(line);
    let end = index + 1;
    while (end < texts.length && !isBlankLine(texts[end]) && !endsDiv(texts[end]) &&
        !isListStart(texts[end]) && !isIndentedListStart(texts[end], continuationColumns) &&
        getFencedCodeEnd(texts, end) === null) {
        end++;
    }

    while (end < texts.length) {
        const start = skipBlankLines(texts, end);
        if (start >= texts.length) {
            return texts.length;
        }
        if (getIndentation(texts[start]) < continuationColumns || endsDiv(texts[start])) {
            return start;
        }
        end = start + 1;
        while (end < texts.length && !isBlankLine(texts[end]) && !endsDiv(texts[end]) &&
            (getIndentation(texts[end]) >= continuationColumns || !isListStart(texts[end]))) {
            end++;
        }
    }
    return end;
}

function isIndentedListStart(line: string, continuationColumns: number): boolean {
    return getIndentation(line) >= continuationColumns && isListStart(line.trimStart());
}

function getIndentation(line: string): number {
    return line.length - line.trimStart().length;
}
