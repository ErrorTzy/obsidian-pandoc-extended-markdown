import type { PandocBlockOptions } from '../blockWalker';

import { walkPandocBlocks } from '../blockWalker';
import { readInlineChunk } from '../inlineChunks';
import { isListStart } from '../sourceLines';
import { getTextWidth } from '../textWidth';
import { readBlockText } from './cellText';

const WIKILINK = /^!?\[\[[^\]\n]+\]\]/;
/** Text which could begin another block, or a table border, at the start of a line. */
const BLOCK_START = /^(?:[-+=#>|:~<]|`{3})/;

/** Wrap an inline sequence. A word wider than the limit keeps a line of its own. */
export function wrapInlineText(text: string, width: number): string[] {
    if (getTextWidth(text) <= width) {
        return [text];
    }
    const lines: string[] = [];
    splitWords(text).forEach(word => {
        const current = lines[lines.length - 1];
        if (current !== undefined && getTextWidth(`${current} ${word}`) <= width) {
            lines[lines.length - 1] = `${current} ${word}`;
        } else {
            lines.push(word);
        }
    });
    return lines;
}

/**
 * Wrap the paragraphs of a block sequence. Other blocks keep their lines, as line
 * breaks have a meaning there, and so may exceed the width.
 */
export function wrapBlockText(
    text: string,
    width: number,
    options: PandocBlockOptions
): string[] {
    const lines = text.split('\n');
    if (lines.every(line => getTextWidth(line) <= width)) {
        return lines;
    }
    const wrapped: string[][] = lines.map(line => [line]);
    walkPandocBlocks(
        lines.map((line, index) => ({ text: line, line: index, offset: 0 })),
        options,
        {
            onParagraph: (container, start, end) => {
                container.lines.slice(start, end + 1).forEach(({ line, offset }) => {
                    wrapped[line] = wrapContainedLine(lines[line], offset, width);
                });
            }
        }
    );
    const result = wrapped.flat();
    return hasSameText(result, lines, options) ? result : lines;
}

/** Continue the containers of a line: quotes repeat their marker, lists indent. */
function wrapContainedLine(line: string, offset: number, width: number): string[] {
    if (getTextWidth(line) <= width) {
        return [line];
    }
    const prefix = line.slice(0, offset);
    const continuation = prefix.replace(/[^>\s]/g, ' ');
    return wrapInlineText(line.slice(offset), width - getTextWidth(prefix))
        .map((text, index) => `${index === 0 ? prefix : continuation}${text}`);
}

function hasSameText(
    left: string[],
    right: string[],
    options: PandocBlockOptions
): boolean {
    const [leftText, rightText] = [left, right].map(lines =>
        readBlockText(lines.join('\n'), lines.map((_, line) => ({ line, column: 0 })), options)
            .text.replace(/ +/g, ' '));
    return leftText === rightText;
}

/** Split text at spaces where a line break would not change its meaning. */
function splitWords(text: string): string[] {
    const words: string[] = [];
    let word = '';
    const flush = (): void => {
        if (!word) {
            return;
        }
        const startsBlock = BLOCK_START.test(word) || isListStart(`${word} x`);
        if (words.length > 0 && startsBlock) {
            words[words.length - 1] += ` ${word}`;
        } else {
            words.push(word);
        }
        word = '';
    };
    for (let offset = 0; offset < text.length;) {
        if (text[offset] === ' ') {
            // An escaped space would become a line break at the end of a line.
            if (!word.endsWith(' ')) {
                flush();
            }
            offset++;
            continue;
        }
        const wikilink = text[offset] === '[' || text[offset] === '!'
            ? text.slice(offset).match(WIKILINK)?.[0]
            : undefined;
        const end = wikilink
            ? offset + wikilink.length
            : readInlineChunk(text, offset)?.end ?? offset + 1;
        word += text.slice(offset, end);
        offset = end;
    }
    flush();
    return words;
}
