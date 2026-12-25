import { readInlineChunk } from '../../../shared/tables/inlineChunks';
import {
    findFenceClosing,
    getFenceOpening
} from '../../../shared/utils/pandocBlockBoundaries';

const MARKDOWN_BREAK = /(?: {2,}|\\)(?=\n[ \t]*\S)/y;
const HTML_BREAK = /^<br\b/i;
const BLOCK = /^(?:UL|OL|PRE|BLOCKQUOTE)$/;

/**
 * Keeps the line breaks which Pandoc shows. Obsidian shows all others too, unless its strict line
 * breaks are on, and what it renders does not tell them apart.
 */
export class LineBreaks {
    private readonly mark: string;

    constructor(source: string) {
        let mark = '\uE000';
        while (source.includes(mark)) {
            mark += '\uE001';
        }
        this.mark = mark;
    }

    /** Mark the line breaks in the source, or in a changed version of it. */
    markIn(source: string): string {
        const lines = source.split('\n');
        const parts: string[] = [];
        let textStart = 0;
        for (let index = 0; index < lines.length; index++) {
            const fence = getFenceOpening(lines, index, lines[index]);
            if (fence) {
                parts.push(markInText(lines.slice(textStart, index).join('\n'), this.mark));
                textStart = (findFenceClosing(lines, index, fence) ?? index) + 1;
                parts.push(lines.slice(index, textStart).join('\n'));
                index = textStart - 1;
            }
        }
        parts.push(markInText(lines.slice(textStart).join('\n'), this.mark));
        return parts.join('\n');
    }

    /** Show the marked line breaks, and none of the others. */
    restoreIn(content: HTMLElement): void {
        content.querySelectorAll('br').forEach(lineBreak => {
            const isMarked = lineBreak.previousSibling?.textContent?.endsWith(this.mark);
            lineBreak.replaceWith(...isMarked ? [] : [' ']);
        });
        content.normalize();
        const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        const texts: Text[] = [];
        while (walker.nextNode()) {
            texts.push(walker.currentNode as Text);
        }
        texts.filter(({ data }) => data.includes(this.mark)).forEach(text => {
            text.replaceWith(...text.data.split(this.mark).flatMap((part, index) =>
                index === 0 ? [part] : [document.createElement('br'), part]));
        });
        // A line break at the end of a paragraph is none. The text of a tight item has no <p>.
        content.querySelectorAll('br').forEach(lineBreak => {
            let next = lineBreak.nextSibling;
            while (next && next.nodeType === Node.TEXT_NODE && !next.textContent?.trim()) {
                next = next.nextSibling;
            }
            if (!next || BLOCK.test(next.nodeName)) {
                lineBreak.remove();
            }
        });
    }
}

function markInText(text: string, mark: string): string {
    let marked = '';
    for (let offset = 0; offset < text.length;) {
        MARKDOWN_BREAK.lastIndex = offset;
        const lineEnd = MARKDOWN_BREAK.exec(text)?.[0];
        const chunk = lineEnd === undefined ? readInlineChunk(text, offset) : null;
        const end = lineEnd === undefined ? chunk?.end ?? offset + 1 : offset + lineEnd.length;
        const part = text.slice(offset, end);
        marked += lineEnd !== undefined || (chunk?.kind === 'html' && HTML_BREAK.test(part)) ? mark : part;
        offset = end;
    }
    return marked;
}
