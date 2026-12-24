import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type {
    PandocBlockContainer,
    PandocBlockKind,
    PandocBlockOptions,
    PandocBlockVisitor,
    PandocNote
} from '../../../shared/tables/blockWalker';
import type { DocumentTable } from '../../../shared/tables/documentTables';
import type { PandocDefinitionListBlock } from '../definition-lists/sourceParser';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { isBlankLine, skipBlankLines } from '../../../shared/tables/sourceLines';
import { findPandocDefinitionListBlocks } from '../definition-lists/sourceParser';

/** Lines of a document without the markup of the container which they are in. */
export interface SourcePart {
    text: string;
    /** The line in the document which the first one is. */
    firstLine: number;
}

/** A fenced div with the line in the document where it starts. */
export interface ContainedDiv {
    startLine: number;
    body: SourcePart;
}

/** Lines to render in place of Obsidian, which reads them as something else. */
export interface SourceBlock {
    startLine: number;
    endLine: number;
    /** Columns of container markup or indentation before the block. */
    offset: number;
    content:
        | { table: DocumentTable }
        | { definitions: PandocDefinitionListBlock }
        | { div: ContainedDiv };
}

/** Which blocks to find. Those in quotes, list items, and footnotes always are. */
export interface BlockScope {
    /** Whether nothing else shows the divs outside of containers. */
    includesDivs: boolean;
    /** Tells which definition lists outside of containers nothing else shows. */
    includesDefinitions: (startLine: number, endLine: number) => boolean;
    /** The line in the document which the first one is. */
    firstLine: number;
}

interface FoundBlock extends SourceBlock {
    note: PandocNote | null;
}

interface LineRange {
    start: number;
    end: number;
}

const POSSIBLE_BLOCK = /:::|^[\s>]*[:~]\s/m;

/**
 * Find the fenced divs and definition lists which nothing else can show. Obsidian does not know
 * them, and neither splits quotes and lists where they start nor tells what it made of them.
 */
export function findSourceBlocks(
    text: string,
    options: PandocBlockOptions,
    config: ProcessorConfig,
    scope: BlockScope
): { blocks: SourceBlock[]; notes: PandocNote[] } {
    if (!POSSIBLE_BLOCK.test(text)) {
        return { blocks: [], notes: [] };
    }
    const finder = new BlockFinder(config, scope);
    walkPandocBlocks(createDocumentLines(text.split('\n')), options, finder);
    const found = finder.finish();
    return {
        blocks: found.filter(({ note }) => !note),
        notes: found.flatMap(({ note }) => note ?? [])
    };
}

/** Get the blocks which are not in another one, as that one renders all of its lines. */
export function selectOuterBlocks(blocks: readonly SourceBlock[]): SourceBlock[] {
    let lastLine = -1;
    return [...blocks]
        .sort((left, right) => left.startLine - right.startLine ||
            left.offset - right.offset || right.endLine - left.endLine)
        .filter(({ startLine, endLine }) => {
            const isOuter = startLine > lastLine;
            lastLine = Math.max(lastLine, endLine);
            return isOuter;
        });
}

class BlockFinder implements PandocBlockVisitor {
    private readonly found: FoundBlock[] = [];
    /** Where the outermost open div of each container starts. */
    private readonly openDivs = new Map<PandocBlockContainer, number>();
    /** The last definitions of each container, which others may follow. */
    private readonly definitions = new Map<PandocBlockContainer, LineRange>();

    constructor(private readonly config: ProcessorConfig, private readonly scope: BlockScope) {}

    readonly onFencedDiv = (container: PandocBlockContainer, index: number, isOpening: boolean): void => {
        const isShown = container.depth === 0 && !this.scope.includesDivs;
        if (isShown || container.inDefinition || this.config.enableFencedDivs === false) {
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
        if (kind !== 'definition' || container.inDefinition ||
            this.config.enableDefinitionLists === false) {
            return;
        }
        const previous = this.definitions.get(container);
        if (previous && skipBlankLines(container.texts, previous.end + 1) === start) {
            previous.end = end;
            return;
        }
        this.addDefinitions(container, previous);
        this.definitions.set(container, { start, end });
    };

    /** Add what ends with its container, and return all blocks. */
    finish(): FoundBlock[] {
        this.openDivs.forEach((_, container) => this.addDiv(container, container.lines.length));
        this.definitions.forEach((range, container) => this.addDefinitions(container, range));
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
                    firstLine: startLine + 1
                }
            }
        });
    }

    private addDefinitions(container: PandocBlockContainer, range: LineRange | undefined): void {
        if (!range) {
            return;
        }
        const { depth, lines, texts } = container;
        const { start, end } = range;
        if (depth === 0 && !this.scope.includesDefinitions(lines[start].line, lines[end].line)) {
            return;
        }
        const firstLine = this.getDocumentLine(container, start);
        findPandocDefinitionListBlocks(texts.slice(start, end + 1).join('\n'), this.config)
            .filter(({ termContainerDepth, nativeListParentIndex }) =>
                termContainerDepth === 0 && nativeListParentIndex === undefined)
            .forEach(block => this.add(
                container,
                { start: start + block.startLine, end: Math.min(start + block.endLine, end) },
                { definitions: moveDefinitions(block, firstLine) }
            ));
    }

    private add(
        { lines, note, texts }: PandocBlockContainer,
        { start, end }: LineRange,
        content: SourceBlock['content']
    ): void {
        let last = end;
        while (last > start && isBlankLine(texts[last])) {
            last--;
        }
        const { line: startLine, offset } = lines[start];
        this.found.push({ startLine, endLine: lines[last].line, offset, content, note });
    }

    private getDocumentLine({ lines }: PandocBlockContainer, index: number): number {
        return this.scope.firstLine + lines[index].line;
    }
}

/** Let the lines of a definition list be those of the document. */
function moveDefinitions(block: PandocDefinitionListBlock, firstLine: number): PandocDefinitionListBlock {
    return {
        ...block,
        startLine: block.startLine + firstLine,
        endLine: block.endLine + firstLine,
        items: block.items.map(item => ({
            ...item,
            startLine: item.startLine + firstLine,
            definitions: item.definitions.map(definition =>
                ({ ...definition, startLine: definition.startLine + firstLine }))
        }))
    };
}
