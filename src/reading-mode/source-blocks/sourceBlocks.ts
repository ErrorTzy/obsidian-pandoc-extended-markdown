import type { ProcessorConfig } from '../../shared/types/processorConfig';
import type {
    PandocBlockContainer,
    PandocBlockKind,
    PandocBlockOptions,
    PandocBlockVisitor,
    PandocContainerContext,
    PandocContainerLine,
    PandocNote
} from '../../shared/blocks/blockWalker';
import type { DocumentTable } from '../../shared/document/documentTables';
import type { DefinitionList } from '../../shared/document/documentDefinitions';
import type { SourceList, SourceListItem } from '../features/extended-lists/sourceLists';
import type { ExtendedListStyle } from '../features/extended-lists/listElement';

import { walkPandocBlocks } from '../../shared/blocks/blockWalker';
import { createDocumentLines, createFragmentLines } from '../../shared/document/documentTables';
import { isBlankLine } from '../../shared/blocks/sourceLines';
import { DefinitionListFinder } from '../../shared/document/documentDefinitions';
import { ListFinder, mayContainExtendedLists } from '../features/extended-lists/sourceLists';

/** Lines of a document without the markup of the container which they are in. */
export interface SourcePart {
    text: string;
    /** The line in the document which the first one is. */
    firstLine: number;
    /** Whether the lines are in a list item, where fewer lists start. */
    inList: boolean;
    /** Whether these are all lines of a note, which can start with properties. */
    isWholeNote?: true;
}

/** Prepare lines for the block walker. */
export function createSourceLines(
    lines: readonly string[],
    { isWholeNote }: Pick<SourcePart, 'isWholeNote'>
): PandocContainerLine[] {
    return isWholeNote ? createDocumentLines(lines) : createFragmentLines(lines);
}

/** An item of a list or a definition without its marker. */
export interface ContainedItem {
    body: SourcePart;
    /** Tells for each paragraph directly in it whether it is just text. */
    plainParagraphs: boolean[];
}

export interface ContainedList extends ExtendedListStyle {
    items: ContainedItem[];
}

export interface ContainedDefinitions {
    items: { term: SourcePart; definitions: ContainedItem[] }[];
}

/** A fenced div with the line in the document where it starts. */
export interface ContainedDiv {
    startLine: number;
    body: SourcePart;
}

/** Inclusive range of source lines. */
export interface SourceRange {
    lineStart: number;
    lineEnd: number;
}

/** Lines to render again, as Obsidian reads them as something else. */
export interface SourceBlock extends SourceRange {
    /** Columns of container markup or indentation before the block. */
    offset: number;
    content: PlacedBlock['content'] | {
        /** The blocks in lines which Obsidian only needs in another form, or not at all. */
        rewritten: PlacedBlock[];
    };
}

/** Lines whose place in what Obsidian renders is taken by an element of the plugin. */
export interface PlacedBlock extends SourceRange {
    offset: number;
    content:
        | { table: DocumentTable }
        | { definitions: ContainedDefinitions }
        | { div: ContainedDiv }
        | { list: ContainedList };
}

interface FoundBlock extends PlacedBlock {
    note: PandocNote | null;
}

interface LineRange {
    start: number;
    end: number;
}

/**
 * A longer list is shown in several parts, as nothing of a part is shown before Obsidian has
 * rendered all of its sections, and all of it is rendered again if one of them changes.
 */
const MAX_TERMS_OF_LONG_LIST = 20;
const POSSIBLE_BLOCK = /:::|^[ \t>]*[:~](?:\s|$)/m;

/** A quick check of whether a text can have blocks which Obsidian does not know. */
function mayContainBlocks(text: string): boolean {
    return POSSIBLE_BLOCK.test(text) || mayContainExtendedLists(text);
}

/**
 * Find the lists and fenced divs which Obsidian does not know. It neither splits quotes and lists
 * where they start, nor tells what it made of them.
 */
export function findSourceBlocks(
    part: SourcePart,
    options: PandocBlockOptions,
    config: ProcessorConfig,
    context: Partial<PandocContainerContext>
): { blocks: PlacedBlock[]; notes: PandocNote[] } {
    if (!mayContainBlocks(part.text)) {
        return { blocks: [], notes: [] };
    }
    const finder = new BlockFinder(config, part);
    walkPandocBlocks(createSourceLines(part.text.split('\n'), part), options, finder, context);
    const found = finder.finish();
    return {
        blocks: found.filter(({ note }) => !note),
        notes: found.flatMap(({ note }) => note ?? [])
    };
}

export function isPlaced(block: SourceBlock): block is PlacedBlock {
    return !('rewritten' in block.content);
}

export function getPlacedBlocks(blocks: readonly SourceBlock[]): PlacedBlock[] {
    return blocks.flatMap(block => 'rewritten' in block.content
        ? block.content.rewritten
        : [block as PlacedBlock]);
}

/** Get the blocks which are not in another one, as that one renders all of its lines. */
export function selectOuterBlocks(blocks: readonly SourceBlock[]): SourceBlock[] {
    const outer: SourceBlock[] = [];
    [...blocks]
        .sort((left, right) => left.lineStart - right.lineStart ||
            left.offset - right.offset || right.lineEnd - left.lineEnd)
        .forEach(block => {
            const last = outer[outer.length - 1];
            if (!last || block.lineStart > last.lineEnd) {
                outer.push(block);
            } else if ('rewritten' in last.content && isPlaced(block)) {
                const { rewritten } = last.content;
                if (rewritten.length === 0 || block.lineStart > rewritten[rewritten.length - 1].lineEnd) {
                    rewritten.push(block);
                }
            }
        });
    return outer;
}

class BlockFinder implements PandocBlockVisitor {
    private readonly found: FoundBlock[] = [];
    /** Where the outermost open div of each container starts. */
    private readonly openDivs = new Map<PandocBlockContainer, number>();
    private readonly definitions = new DefinitionListFinder();
    private readonly lists: ListFinder;

    constructor(
        private readonly config: ProcessorConfig,
        private readonly part: SourcePart
    ) {
        this.lists = new ListFinder(config, part.isWholeNote === true);
    }

    readonly onListItem = (
        container: PandocBlockContainer,
        start: number,
        end: number,
        item: PandocBlockContainer,
        continuesList: boolean
    ): void => {
        if (!container.inDefinition) {
            this.lists.addItem(container, start, end, item, continuesList);
            this.definitions.addItem(container, start, item);
        }
    };

    readonly onFencedDiv = (container: PandocBlockContainer, index: number, isOpening: boolean): void => {
        // Others show the divs of a note, whose sections they move.
        const isShown = container.depth === 0 && this.part.isWholeNote;
        if (isShown || container.inDefinition || !this.config.enableFencedDivs) {
            return;
        }
        if (isOpening && container.openDivCount === 0) {
            this.openDivs.set(container, index);
        } else if (!isOpening && container.openDivCount === 1) {
            this.addDiv(container, index, index);
        }
    };

    readonly onBlock = (
        container: PandocBlockContainer,
        start: number,
        end: number,
        kind: PandocBlockKind
    ): void => {
        this.lists.addBlock(container, end, kind);
        // Those in another definition are found when that is rendered.
        if (!container.inDefinition || kind === 'paragraph') {
            this.definitions.addBlock(container, start, end, kind);
        }
    };

    /** Add what ends with its container, and return all blocks. */
    finish(): FoundBlock[] {
        this.openDivs.forEach((_, container) => this.addDiv(container, container.lines.length));
        if (this.config.enableDefinitionLists) {
            this.definitions.lists.forEach(list => this.addDefinitions(list));
        }
        this.lists.finish().forEach(({ container, list }) => this.addList(container, list));
        return this.found;
    }

    /** Add the open div of a container, whose body ends before a line. */
    private addDiv(container: PandocBlockContainer, bodyEnd: number, closing?: number): void {
        const start = this.openDivs.get(container) ?? 0;
        this.openDivs.delete(container);
        const startLine = this.getDocumentLine(container, start);
        this.add(container, { start, end: closing ?? bodyEnd - 1 }, {
            div: {
                startLine,
                body: {
                    text: container.texts.slice(start + 1, bodyEnd).join('\n'),
                    firstLine: startLine + 1,
                    inList: container.inList
                }
            }
        });
    }

    private addList(container: PandocBlockContainer, { items, ...style }: SourceList): void {
        const range = { start: items[0].start, end: items[items.length - 1].end };
        this.add(container, range, { list: { ...style, items: items.map(this.readItem) } });
    }

    private readonly readItem = (
        { content, plainParagraphs }: Pick<SourceListItem, 'content' | 'plainParagraphs'>
    ): ContainedItem => ({
        body: {
            text: content.texts.join('\n'),
            firstLine: this.getDocumentLine(content, 0),
            inList: true
        },
        plainParagraphs
    });

    private addDefinitions({ container, items }: DefinitionList): void {
        const canBeSplit = this.part.isWholeNote && container.depth === 0;
        let part: DefinitionList['items'] = [];
        items.forEach((item, index) => {
            part.push(item);
            const next = items[index + 1];
            if (next && !(canBeSplit && part.length >= MAX_TERMS_OF_LONG_LIST &&
                isBlankLine(container.texts[next.start - 1]))) {
                return;
            }
            this.add(container, { start: part[0].start, end: item.end }, {
                definitions: {
                    items: part.map(({ term, start, definitions }) => ({
                        term: {
                            text: term,
                            firstLine: this.getDocumentLine(container, start),
                            inList: container.inList
                        },
                        definitions: definitions.map(this.readItem)
                    }))
                }
            });
            part = [];
        });
    }

    private add(
        { lines, note, texts }: PandocBlockContainer,
        { start, end }: LineRange,
        content: PlacedBlock['content']
    ): void {
        let last = end;
        while (last > start && isBlankLine(texts[last])) {
            last--;
        }
        const { line: lineStart, offset } = lines[start];
        this.found.push({ lineStart, lineEnd: lines[last].line, offset, content, note });
    }

    private getDocumentLine({ lines }: PandocBlockContainer, index: number): number {
        return this.part.firstLine + lines[index].line;
    }
}
