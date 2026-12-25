/**
 * Rewrites lines which Obsidian reads in another way than Pandoc, so that both show the same. An
 * example is a list without the blank line which it needs, as in `text\n- a`: Obsidian shows
 * `text\n\- a` as text. All lines keep their numbers, and the text its meaning for Pandoc.
 */
import type {
    PandocBlockContainer,
    PandocBlockOptions,
    PandocContainerContext,
    PandocContainerLine
} from '../../../shared/tables/blockWalker';
import type { SourcePart } from '../tables/sourceBlocks';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { getRawColumn } from '../../../shared/tables/documentTables';
import { readInlineChunk } from '../../../shared/tables/inlineChunks';
import { isPandocThematicBreak } from '../../../shared/utils/pandocListMarkers';
import { createSourceLines } from '../tables/sourceBlocks';

/** The end is inclusive. */
interface LineRange {
    lineStart: number;
    lineEnd: number;
}

export interface ObsidianSource {
    text: string;
    /** The outermost blocks with other lines than before. */
    changedBlocks: LineRange[];
    /** Lines of footnotes which Obsidian takes for blocks after them. */
    strayNoteLines: LineRange[];
    /** The lines of the labels of footnotes with other lines than before. */
    changedNotes: ReadonlySet<number>;
}

interface OuterBlock extends LineRange {
    isNote: boolean;
    isListItem: boolean;
}

interface Rewrite {
    lineStart: number;
    /** Columns of container markup before the first line. */
    offset: number;
    /** The new lines without the markup of the containers around them. */
    texts: string[];
    /** Whether they belong to the footnote which starts before them. */
    isStray: boolean;
    /** The line of the label of their footnote. */
    noteLine: number | undefined;
}

/** Each pass reaches the blocks in one more container, of which a corrupted note can have many. */
const MAX_PASSES = 8;
const LIST_MARKER = /^\s*(?:[-+*]|\d+[.)])\s+\S/;
/** A list which starts right after text, also in a quote. Other numbers do not start one there. */
const LIST_AFTER_TEXT = /^[\s>]*(?:[-+*]|1[.)])\s+\S/;
/** What Obsidian takes for the start of a block, up to the characters which make it one. */
const BLOCK_START = /^(?:[-+*](?=\s)|\d+[.)](?=\s)|>|#{1,6}(?=\s|$)|~{3,}|`{3,}(?=[^`]*$)|(?:[*_-]\s*){3,}$|[-=]+\s*$)/;
const QUOTE = /^ {0,3}>/;
const NOTE_LABEL = /^ {0,3}\[\^[^\]]+\]:/;
const NOTE_INDENTATION = '    ';
const CALLOUT_TITLE = /^\[![^\]]+\]/;

/** Rewrite the lines of a text, and tell which ones have changed. */
export function rewriteForObsidian(
    part: SourcePart,
    options: PandocBlockOptions,
    context: Partial<PandocContainerContext>
): ObsidianSource {
    const lines = part.text.split('\n');
    const changedLines = new Set<number>();
    const changedNotes = new Set<number>();
    const strayNoteLines: LineRange[] = [];
    let outerBlocks: OuterBlock[] = [];
    for (let pass = 0; pass < MAX_PASSES; pass++) {
        const found = findRewrites(createSourceLines(lines, part), options, context, changedLines);
        outerBlocks = found.outerBlocks;
        if (found.rewrites.length === 0) {
            break;
        }
        found.rewrites.forEach(({ lineStart, offset, texts, isStray, noteLine }) => {
            lines.splice(lineStart, texts.length, ...addContainerMarkup(lines[lineStart], offset, texts));
            texts.forEach((_, index) => changedLines.add(lineStart + index));
            if (noteLine !== undefined) {
                changedNotes.add(noteLine);
            }
            if (isStray) {
                strayNoteLines.push({ lineStart, lineEnd: lineStart + texts.length - 1 });
            }
        });
    }
    return {
        text: changedLines.size > 0 ? lines.join('\n') : part.text,
        changedBlocks: changedLines.size > 0
            ? outerBlocks.filter(block => !block.isNote && hasLine(changedLines, block))
            : [],
        strayNoteLines,
        changedNotes
    };
}

function hasLine(lines: ReadonlySet<number>, { lineStart, lineEnd }: LineRange): boolean {
    for (let line = lineStart; line <= lineEnd; line++) {
        if (lines.has(line)) {
            return true;
        }
    }
    return false;
}

/** Find the lines to rewrite, except for those which are in others. */
function findRewrites(
    lines: PandocContainerLine[],
    options: PandocBlockOptions,
    { firstExample, ...context }: Partial<PandocContainerContext>,
    changedLines: ReadonlySet<number>
): { rewrites: Rewrite[]; outerBlocks: OuterBlock[] } {
    const rewrites: Rewrite[] = [];
    const outerBlocks: OuterBlock[] = [];
    walkPandocBlocks(lines, options, {
        onBlock: (container, start, end, kind) => {
            if (container.depth === 0) {
                addOuterBlock(outerBlocks, container, start, end);
            }
            const texts = container.texts.slice(start, end + 1);
            const isNote = kind === 'other' && NOTE_LABEL.test(texts[0]);
            const rewritten = kind === 'paragraph'
                ? rewriteParagraph(texts, container, index =>
                    changedLines.has(container.lines[start + index].line))
                : isNote ? rewriteNote(texts) : QUOTE.test(texts[0]) ? rewriteQuote(texts) : null;
            if (!rewritten) {
                return;
            }
            // A container comes after the blocks in it.
            const { line } = container.lines[start];
            while (rewrites.length > 0 && rewrites[rewrites.length - 1].lineStart >= line) {
                rewrites.pop();
            }
            // Obsidian has read the first lines of a footnote correctly.
            const { line: lineStart, offset } = container.lines[end + 1 - rewritten.length];
            rewrites.push({
                lineStart,
                offset,
                texts: rewritten,
                isStray: isNote,
                noteLine: isNote ? line : container.note?.line
            });
        }
        // The walk changes the first example as soon as it finds one.
    }, { ...context, firstExample: { label: firstExample?.label ?? null } });
    return { rewrites, outerBlocks };
}

/** Add a block, along with the other items of its list, which Obsidian may have split. */
function addOuterBlock(blocks: OuterBlock[], { lines, texts }: PandocBlockContainer, start: number, end: number): void {
    let lastLine = end;
    while (texts[lastLine].trim() === '') {
        lastLine--;
    }
    const isListItem = LIST_MARKER.test(texts[start]);
    const previous = blocks[blocks.length - 1];
    if (isListItem && previous?.isListItem) {
        previous.lineEnd = lines[lastLine].line;
    } else {
        blocks.push({
            lineStart: lines[start].line,
            lineEnd: lines[lastLine].line,
            isNote: NOTE_LABEL.test(texts[start]),
            isListItem
        });
    }
}

/** Escape what Obsidian would take for blocks after the first line of a paragraph. */
function rewriteParagraph(
    texts: readonly string[],
    { inList, quoteDepth }: PandocBlockContainer,
    isChanged: (index: number) => boolean
): string[] | null {
    const isMisread = (line: string, index: number): boolean =>
        (LIST_AFTER_TEXT.test(line) && !isPandocThematicBreak(line)) || (inList && QUOTE.test(line)) ||
        (index > 0 && isChanged(index) && BLOCK_START.test(line.trimStart()));
    // Obsidian shows the title of a callout apart from the text below it, which can be a list.
    const firstLine = quoteDepth > 0 && CALLOUT_TITLE.test(texts[0]) ? 1 : 0;
    if (!texts.some(isMisread) || isMisread(texts[firstLine], 0)) {
        return null;
    }
    const lines = joinInlineLines(texts.join('\n')).split('\n');
    if (!lines.some(isMisread)) {
        return null;
    }
    return texts.map((_, index) => index === 0
        ? lines[0]
        // The paragraph has fewer lines if some were joined.
        : (lines[index] ?? '').trimStart().replace(BLOCK_START, start => start.replace(/[^\s\d]/g, '\\$&')));
}

/** Join the lines of code, formulas, and tags, in which a marker cannot be escaped. */
function joinInlineLines(text: string): string {
    let joined = '';
    for (let offset = 0; offset < text.length;) {
        const chunk = readInlineChunk(text, offset);
        const end = chunk?.end ?? offset + 1;
        const source = text.slice(offset, end);
        joined += chunk ? source.replace(/\s*\n\s*/g, ' ') : source;
        offset = end;
    }
    return joined;
}

/** Mark all lines of a quote if Obsidian ends it at one without a `>`. */
function rewriteQuote(texts: readonly string[]): string[] | null {
    const endsQuote = (line: string): boolean => !QUOTE.test(line) &&
        (LIST_MARKER.test(line) || /^ {4}|^ {0,3}~{3}/.test(line) || isPandocThematicBreak(line));
    return texts.some(endsQuote)
        ? texts.map(line => QUOTE.test(line) ? line : `> ${line.trimStart()}`)
        : null;
}

/** Indent the lines of a footnote from the list on at which Obsidian ends it. */
function rewriteNote(texts: readonly string[]): string[] | null {
    const start = texts.findIndex((line, index) =>
        index > 0 && LIST_MARKER.test(line) && !line.startsWith(NOTE_INDENTATION));
    return start < 0 ? null : texts.slice(start).map(line =>
        line === '' || line.startsWith(NOTE_INDENTATION) ? line : NOTE_INDENTATION + line.trimStart());
}

/** Put the lines into the containers of the first one. Those of a list item have its indentation. */
function addContainerMarkup(firstLine: string, offset: number, texts: readonly string[]): string[] {
    const markup = firstLine.slice(0, getRawColumn(firstLine, offset));
    const continuation = markup.replace(/[^>\s]/g, ' ');
    return texts.map((text, index) =>
        text === '' ? continuation.trimEnd() : `${index === 0 ? markup : continuation}${text}`);
}
