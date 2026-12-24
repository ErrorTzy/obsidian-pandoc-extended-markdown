/**
 * Rewrites table content so that a CommonMark-based renderer produces the blocks
 * and line breaks which Pandoc's reader would.
 */
import type { PandocTable } from './types';

import { walkPandocBlocks } from './blockWalker';
import type { PandocBlockContainer, PandocBlockOptions } from './blockWalker';
import { getWikilinkEnd, readInlineChunk } from './inlineChunks';

const HARD_BREAK = '<br>';

export interface PreparedTableContent {
    /** Whether the content is one paragraph, which Pandoc writes without `<p>`. */
    inline: boolean;
    markdown: string;
    /** Tables nested in a grid cell, in the order of their placeholders. */
    nestedTables: PandocTable[];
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
    const lines: Array<string | null> = source.split('\n');
    const nestedTables: PandocTable[] = [];
    let paragraphs = 0;
    let firstParagraph = '';
    const replaceLines = (
        container: PandocBlockContainer,
        start: number,
        end: number,
        text: string
    ): void => {
        const { line, offset } = container.lines[start];
        lines[line] = `${(lines[line] ?? '').slice(0, offset)}${text}`;
        for (let index = start + 1; index <= end; index++) {
            lines[container.lines[index].line] = null;
        }
    };

    walkPandocBlocks(
        source.split('\n').map((text, line) => ({ text, line, offset: 0 })),
        options,
        {
            onParagraph: (container, start, end) => {
                const paragraph = container.texts.slice(start, end + 1).join('\n').trim();
                const joined = joinInlineLines(paragraph, transformText);
                paragraphs++;
                firstParagraph = paragraph;
                replaceLines(container, start, end, joined);
            },
            onTable: (container, table) => {
                // Blank lines keep the placeholder apart from adjacent Markdown.
                replaceLines(
                    container,
                    table.startLine,
                    table.endLine,
                    `${placeholder(nestedTables.length)}\n`
                );
                nestedTables.push(table);
            }
        }
    );

    if (paragraphs === 1 && firstParagraph === source.trim()) {
        return {
            inline: true,
            markdown: joinInlineLines(firstParagraph, transformText),
            nestedTables
        };
    }
    return {
        inline: false,
        markdown: lines.filter(line => line !== null).join('\n'),
        nestedTables
    };
}
