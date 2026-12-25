/**
 * Rewrites table content so that a CommonMark-based renderer produces the blocks
 * and line breaks which Pandoc's reader would.
 */
import type { DefinitionItem } from '../document/documentDefinitions';
import type { PandocBlockContainer, PandocBlockKind, PandocBlockOptions, PandocBlockVisitor } from '../blocks/blockWalker';
import type { PandocTable } from './types';

import { DefinitionListFinder } from '../document/documentDefinitions';
import { readHashMarkers } from '../lists/hashListMarkers';
import { walkPandocBlocks } from '../blocks/blockWalker';
import { createFragmentLines } from '../document/documentTables';
import { getWikilinkEnd, readInlineChunk } from '../inline/inlineChunks';

const HARD_BREAK = '<br>';

export interface PreparedTableContent {
    /** Whether the content is one paragraph, which Pandoc writes without `<p>`. */
    inline: boolean;
    markdown: string;
    /** What is in the place of each placeholder. */
    nestedBlocks: NestedBlock[];
}

/** A block in a grid cell which Obsidian does not know. */
export type NestedBlock =
    | { kind: 'table'; table: PandocTable }
    /** The lines between the fences of a div. */
    | { kind: 'div'; body: string }
    | { kind: 'definitions'; items: readonly DefinitionItem[] };

interface LocatedBlock {
    container: PandocBlockContainer;
    /** Indexes of its lines in the container. */
    start: number;
    end: number;
    block: NestedBlock;
}

/** Transforms literal inline text, leaving code, math, HTML, and escapes alone. */
export type InlineTextTransform = (text: string) => string;

/** Put an inline sequence on one line: soft breaks are spaces, hard breaks tags. */
export function joinInlineLines(
    source: string,
    transformText: InlineTextTransform = text => text
): string {
    let result = '';
    let text = '';
    const flush = (): void => {
        result += text && transformText(text);
        text = '';
    };
    for (let offset = 0; offset < source.length;) {
        const lineBreak = readLineBreak(source, offset);
        const wikilinkEnd = getWikilinkEnd(source, offset);
        const chunk = readInlineChunk(source, offset);
        if (lineBreak) {
            text += lineBreak.isHard ? '' : ' ';
            if (lineBreak.isHard) {
                flush();
                result += HARD_BREAK;
            }
            offset = lineBreak.end;
        } else if (wikilinkEnd !== null) {
            flush();
            // Table cells escape the alias separator of a wikilink.
            result += source.slice(offset, wikilinkEnd).replace(/\\\|/g, '|');
            offset = wikilinkEnd;
        } else if (chunk) {
            flush();
            result += source.slice(offset, chunk.end).replace(/\s*\n\s*/g, ' ');
            offset = chunk.end;
        } else {
            // Spaces are not followed by a line break if the first one is not.
            const end = Math.max(offset + 1, getSpacesEnd(source, offset));
            text += source.slice(offset, end);
            offset = end;
        }
    }
    flush();
    return result;
}

/** Read a line break, with the spaces around it. */
function readLineBreak(source: string, offset: number): { isHard: boolean; end: number } | null {
    const isEscaped = source[offset] === '\\';
    const lineEnd = isEscaped ? offset + 1 : getSpacesEnd(source, offset);
    return source[lineEnd] === '\n'
        ? { isHard: isEscaped || lineEnd - offset >= 2, end: getSpacesEnd(source, lineEnd + 1) }
        : null;
}

function getSpacesEnd(source: string, offset: number): number {
    while (source[offset] === ' ') {
        offset++;
    }
    return offset;
}

/** Prepare a grid cell, whose content is a sequence of blocks. */
export function prepareBlockContent(
    source: string,
    options: PandocBlockOptions,
    placeholder: (index: number) => string,
    transformText?: InlineTextTransform
): PreparedTableContent {
    const sourceLines = numberHashItems(source.split('\n'), options);
    const lines: Array<string | null> = [...sourceLines];
    let paragraphs = 0;
    let firstParagraph = '';
    const replaceLines = (
        container: PandocBlockContainer,
        start: number,
        end: number,
        getText: (prefix: string) => string
    ): void => {
        const { line, offset } = container.lines[start];
        const prefix = sourceLines[line].slice(0, offset);
        lines[line] = `${prefix}${getText(prefix)}`;
        for (let index = start + 1; index <= end; index++) {
            lines[container.lines[index].line] = null;
        }
    };

    const finder = new NestedBlockFinder(options, (container, start, end) => {
        const paragraph = container.texts.slice(start, end + 1).join('\n').trim();
        const joined = joinInlineLines(paragraph, transformText);
        paragraphs++;
        firstParagraph = paragraph;
        replaceLines(container, start, end, () => joined);
    });
    walkPandocBlocks(createFragmentLines(sourceLines), options, finder);
    const nested = finder.finish();
    nested.forEach(({ container, start, end }, index) =>
        // Blank lines keep the placeholder apart from adjacent Markdown.
        replaceLines(container, start, end, prefix =>
            `${placeholder(index)}\n${prefix.replace(/[^>\s]/g, ' ').trimEnd()}`));
    const nestedBlocks = nested.map(({ block }) => block);

    if (paragraphs === 1 && firstParagraph === source.trim()) {
        return {
            inline: true,
            markdown: joinInlineLines(firstParagraph, transformText),
            nestedBlocks
        };
    }
    return {
        inline: false,
        markdown: lines.filter(line => line !== null).join('\n'),
        nestedBlocks
    };
}

/**
 * Give list items with a `#` a number, so that Obsidian knows them. It only reads that of the
 * first one, and more digits would change how far the lines below have to be indented.
 */
function numberHashItems(lines: string[], options: PandocBlockOptions): string[] {
    if (!options.hashLists) {
        return lines;
    }
    const markers = readHashMarkers(createFragmentLines(lines), options);
    return lines.map((line, index) => {
        const digit = markers.get(index)?.match(/^\d*(\d)[.)]$/)?.[1];
        return digit ? line.replace(/#(?=[.)])/, digit) : line;
    });
}

/** Finds the blocks of a cell which Obsidian does not know. */
class NestedBlockFinder implements PandocBlockVisitor {
    private readonly found: LocatedBlock[] = [];
    /** Where the outermost open div of each container starts. */
    private readonly openDivs = new Map<PandocBlockContainer, number>();
    private readonly definitions = new DefinitionListFinder();

    constructor(
        private readonly options: PandocBlockOptions,
        readonly onParagraph: (container: PandocBlockContainer, start: number, end: number) => void
    ) {}

    readonly onTable = (container: PandocBlockContainer, table: PandocTable): void => {
        const { startLine: start, endLine: end } = table;
        this.found.push({ container, start, end, block: { kind: 'table', table } });
    };

    readonly onFencedDiv = (container: PandocBlockContainer, index: number, isOpening: boolean): void => {
        if (!this.options.fencedDivs) {
            return;
        }
        if (isOpening && container.openDivCount === 0) {
            this.openDivs.set(container, index);
        } else if (!isOpening && container.openDivCount === 1) {
            this.addDiv(container, index);
        }
    };

    readonly onListItem = (
        container: PandocBlockContainer,
        start: number,
        _end: number,
        content: PandocBlockContainer
    ): void => this.definitions.addItem(container, start, content);

    readonly onBlock = (
        container: PandocBlockContainer,
        start: number,
        end: number,
        kind: PandocBlockKind
    ): void => this.definitions.addBlock(container, start, end, kind);

    /** Get the blocks which are not in another one, as that one shows all of its lines. */
    finish(): LocatedBlock[] {
        this.openDivs.forEach((_, container) => this.addDiv(container));
        if (this.options.definitionLists) {
            this.definitions.lists.forEach(({ container, items }) => this.found.push({
                container,
                start: items[0].start,
                end: items[items.length - 1].end,
                block: { kind: 'definitions', items }
            }));
        }
        const located = this.found.map(found => {
            const { lines } = found.container;
            const { line: firstLine, offset } = lines[found.start];
            return { ...found, firstLine, offset, lastLine: lines[found.end].line };
        });
        let shownLines = 0;
        return located
            .sort((left, right) => left.firstLine - right.firstLine || left.offset - right.offset)
            .filter(({ firstLine, lastLine }) => {
                const isOuter = firstLine >= shownLines;
                shownLines = Math.max(shownLines, lastLine + 1);
                return isOuter;
            });
    }

    /** Add the open div of a container, which ends with it if there is no closing fence. */
    private addDiv(container: PandocBlockContainer, closing?: number): void {
        const start = this.openDivs.get(container) ?? 0;
        this.openDivs.delete(container);
        const bodyEnd = closing ?? container.lines.length;
        this.found.push({
            container,
            start,
            end: closing ?? bodyEnd - 1,
            block: { kind: 'div', body: container.texts.slice(start + 1, bodyEnd).join('\n') }
        });
    }
}
