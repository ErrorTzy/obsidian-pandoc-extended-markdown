import { App } from 'obsidian';

import type { SectionInput } from './tables/fakePreview';

import { parseHtml } from './tables/fakePreview';

interface Line {
    text: string;
    line: number;
}

interface Block {
    html: string;
    start: number;
    end: number;
}

const ITEM = /^( {0,3})([-+*]|\d+[.)])( +|$)(.*)$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
/** What ends the text of a list item, which includes the quotes after it. */
const ENDS_ITEM = /^ {0,3}(?:[-+*] |1[.)] |#+ |~{3}|`{3}(?!.*`)|<pre|\*{3,}$|_{3,}$)/;
const ENDS_PARAGRAPH = /^ {0,3}(?:>|[-+*] |1[.)] |#+ |~{3}|`{3}(?!.*`)|<pre|\*{3,}$|_{3,}$)/;

/** Render the blocks which Obsidian knows, like it does without a preview. */
export function renderMarkdown(_app: App, markdown: string, target: HTMLElement): Promise<void> {
    target.append(...parseHtml(readBlocks(toLines(markdown), false).map(({ html }) => html).join('')));
    return Promise.resolve();
}

/** Split a note into the sections of a preview, whose list items have their lines. */
export function createSections(text: string): SectionInput[] {
    return readBlocks(toLines(text), true).map(({ html, start, end }) => [
        html.replace(/ data-line="(\d+)"/g, (_, line: string) => ` data-line="${Number(line) - start}"`),
        start,
        end
    ]);
}

function toLines(text: string): Line[] {
    return text.split('\n').map((line, index) => ({ text: line, line: index }));
}

function readBlocks(lines: Line[], hasLines: boolean): Block[] {
    const blocks: Block[] = [];
    for (let index = 0; index < lines.length;) {
        if (isBlank(lines[index])) {
            index++;
            continue;
        }
        const { html, length } = readBlock(lines.slice(index), hasLines);
        let last = index + length - 1;
        while (isBlank(lines[last])) {
            last--;
        }
        blocks.push({ html, start: lines[index].line, end: lines[last].line });
        index += length;
    }
    return blocks;
}

function readBlock(lines: Line[], hasLines: boolean): { html: string; length: number } {
    const [{ text }] = lines;
    if (text.startsWith('<pre')) {
        const length = lines.findIndex(line => line.text.includes('</pre>')) + 1;
        return { html: lines.slice(0, length).map(line => line.text).join('\n'), length };
    }
    if (RULE.test(text)) {
        return { html: '<hr>', length: 1 };
    }
    const heading = text.match(/^(#+) (.*)$/);
    if (heading) {
        return { html: `<h${heading[1].length}>${heading[2]}</h${heading[1].length}>`, length: 1 };
    }
    const fence = text.match(/^(?:`{3}|~{3})(?!.*`)/)?.[0];
    const closing = lines.findIndex((line, index) => index > 0 && fence !== undefined && line.text.startsWith(fence));
    if (closing > 0) {
        const code = lines.slice(1, closing).map(line => line.text).join('\n');
        return { html: `<pre><code>${code}\n</code></pre>`, length: closing + 1 };
    }
    if (/^ {4}/.test(text)) {
        const length = countWhile(lines, line => isBlank(line) || line.text.startsWith('    '));
        const code = lines.slice(0, length).map(line => line.text.slice(4)).join('\n').trimEnd();
        return { html: `<pre><code>${code}\n</code></pre>`, length };
    }
    if (/^ {0,3}>/.test(text)) {
        const length = countWhile(lines, ({ text: line }) => /^ {0,3}>/.test(line) ||
            (line.trim() !== '' && !ENDS_PARAGRAPH.test(line) && !line.startsWith('    ')));
        const content = lines.slice(0, length).map(({ text: line, line: number }) =>
            ({ text: line.replace(/^ {0,3}> ?/, ''), line: number }));
        const [, isCallout, title = ''] = content[0].text.match(/^(\[!\w+\])(?: (.+))?$/) ?? [];
        const html = joinBlocks(isCallout ? content.slice(1) : content, hasLines);
        return {
            html: isCallout
                ? `<div class="callout">${title && `<div class="callout-title">${title}</div>`}` +
                    `<div class="callout-content">${html}</div></div>`
                : `<blockquote>${html}</blockquote>`,
            length
        };
    }
    return ITEM.test(text) ? readList(lines, hasLines) : readParagraph(lines);
}

function readParagraph(lines: Line[]): { html: string; length: number } {
    const length = countWhile(lines, (line, index) =>
        !isBlank(line) && (index === 0 || !ENDS_PARAGRAPH.test(line.text)));
    const content = lines.slice(0, length).map(line => line.text.trim()).join('<br>\n')
        .replace(/(?<![\\`])(`+)(?!`)(.+?)(?<!`)\1(?!`)/gs, (_, _ticks, code: string) =>
            `<code>${code.replace(/<br>\n/g, ' ').replace(/</g, '&lt;').trim()}</code>`)
        .replace(/(?<!\\)\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(?<!\\)\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/\\([!-/:-@[-`{-~])/g, '$1');
    return { html: `<p>${content}</p>`, length };
}

function readList(lines: Line[], hasLines: boolean): { html: string; length: number } {
    const isOrdered = /\d/.test((lines[0].text.match(ITEM) as RegExpMatchArray)[2]);
    const items: Line[][] = [];
    let length = 0;
    let match = lines[0].text.match(ITEM);
    while (match && /\d/.test(match[2]) === isOrdered) {
        const indent = match[1].length + match[2].length + (match[3].length || 1);
        const first = { text: match[4], line: lines[length].line };
        const rest = lines.slice(length + 1);
        const count = countWhile(rest, (line, index) => isBlank(line) ||
            line.text.startsWith(' '.repeat(indent)) ||
            (!isBlank(rest[index - 1] ?? first) && !ITEM.test(line.text) && !ENDS_ITEM.test(line.text)));
        items.push([first, ...rest.slice(0, count).map(({ text, line }) =>
            ({ text: text.startsWith(' '.repeat(indent)) ? text.slice(indent) : text.trim(), line }))]);
        length += count + 1;
        match = lines[length]?.text.match(ITEM) ?? null;
    }
    const isLoose = items.some((item, index) => {
        const blocks = readBlocks(item, false);
        return (index < items.length - 1 && isBlank(item[item.length - 1])) ||
            blocks.some(({ end }, block) => block < blocks.length - 1 &&
                blocks[block + 1].start > end + 1);
    });
    const html = items.map(item => {
        const content = joinBlocks(item, hasLines);
        const line = hasLines ? ` data-line="${item[0].line}"` : '';
        return `<li${line}>${isLoose ? content : content.replace(/^<p>(.*?)<\/p>/s, '$1')}</li>`;
    }).join('');
    const start = isOrdered ? parseInt(lines[0].text.trim(), 10) : 1;
    return { html: isOrdered ? `<ol${start === 1 ? '' : ` start="${start}"`}>${html}</ol>` : `<ul>${html}</ul>`, length };
}

function joinBlocks(lines: Line[], hasLines: boolean): string {
    return readBlocks(lines, hasLines).map(({ html }) => html).join('');
}

function countWhile(lines: Line[], isIncluded: (line: Line, index: number) => boolean): number {
    const end = lines.findIndex((line, index) => !isIncluded(line, index));
    return end < 0 ? lines.length : end;
}

function isBlank({ text }: Line): boolean {
    return text.trim() === '';
}
