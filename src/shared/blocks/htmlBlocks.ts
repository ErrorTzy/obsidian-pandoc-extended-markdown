import { LineSearch } from './lineSearch';

/** Tags which Pandoc reads as blocks, and never as a part of a paragraph. */
const HTML_BLOCK_BOUNDARY = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|search|section|style|summary|table|tbody|td|textarea|tfoot|th|thead|title|tr|track|ul)(?:[ \t]|\/?>|$)/i;

export function isHtmlBlockBoundary(line: string): boolean {
    return HTML_BLOCK_BOUNDARY.test(line);
}

/** Get the last line of a comment, an instruction, or an element whose text is not parsed. */
export function getRawHtmlBlockEndIndex(lines: string[], index: number): number | null {
    const line = lines[index];
    if (/^ {0,3}<!--/.test(line)) {
        return findClosingLine(lines, index, '-->');
    }
    if (/^ {0,3}<\?/.test(line)) {
        return findClosingLine(lines, index, '?>');
    }
    const tag = line.match(/^ {0,3}<(script|pre|style|textarea)(?:[ \t]|>|$)/i)?.[1];
    return tag ? findClosingLine(lines, index, `</${tag}>`, true) : null;
}

function findClosingLine(
    lines: string[],
    index: number,
    closingText: string,
    ignoreCase = false
): number {
    const found = LineSearch.of(lines).findText(closingText, index, ignoreCase);
    return found < 0 ? lines.length - 1 : found;
}
