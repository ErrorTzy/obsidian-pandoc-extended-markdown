import { readInlineChunk } from '../../../shared/tables/inlineChunks';
import {
    findFenceClosing,
    getFenceOpening
} from '../../../shared/utils/pandocBlockBoundaries';

const MARKDOWN_BREAK = /(?: {2,}|\\)(?=\n[ \t]*\S)/y;
const HTML_BREAK = /^<br\b/i;

let breakCount = 0;

/**
 * Mark the line breaks which Pandoc shows. Obsidian shows all others too, unless its strict line
 * breaks are on, and what it renders does not tell them apart.
 */
export function markLineBreaks(source: string): { source: string; mark: string } {
    let mark: string;
    do {
        mark = `\uE000pem-hard-break-${breakCount++}\uE001`;
    } while (source.includes(mark));

    const lines = source.split('\n');
    const parts: string[] = [];
    let textStart = 0;
    for (let index = 0; index < lines.length; index++) {
        const fence = getFenceOpening(lines, index, lines[index]);
        if (fence) {
            parts.push(markInText(lines.slice(textStart, index).join('\n'), mark));
            textStart = (findFenceClosing(lines, index, fence) ?? index) + 1;
            parts.push(lines.slice(index, textStart).join('\n'));
            index = textStart - 1;
        }
    }
    parts.push(markInText(lines.slice(textStart).join('\n'), mark));
    return { source: parts.join('\n'), mark };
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

/** Show the marked line breaks, and none of the others. */
export function restoreLineBreaks(content: DocumentFragment, mark: string): void {
    content.querySelectorAll('br').forEach(lineBreak => {
        const isMarked = lineBreak.previousSibling?.textContent?.endsWith(mark);
        lineBreak.replaceWith(...isMarked ? [] : [' ']);
    });
    content.normalize();
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) {
        texts.push(walker.currentNode as Text);
    }
    texts.filter(({ data }) => data.includes(mark)).forEach(text => {
        text.replaceWith(...text.data.split(mark).flatMap((part, index) =>
            index === 0 ? [part] : [document.createElement('br'), part]));
    });
    content.querySelectorAll('br + ul, br + ol, br + pre, br + blockquote').forEach(block => {
        // A line break at the end of a paragraph is none. The text before it has no <p> in a tight item.
        if (!block.previousSibling?.textContent?.trim()) {
            block.previousElementSibling?.remove();
        }
    });
}
