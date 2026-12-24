import { LineSearch, readTag } from './lineSearch';
import {
    getPandocContainerContent,
    getQuoteMarkerEnd,
    isPandocThematicBreak
} from './pandocListMarkers';
import { getRawTexCommandBlockEndIndex } from './pandocRawTexBlocks';
import { getIndentColumns } from './orderedListMarkers';

export interface FenceState {
    character: '`' | '~';
    length: number;
    indentColumns: number;
}

export interface IndentedBacktickCodeSpan {
    endIndex: number;
    text: string;
}

export interface RawHtmlContainerOpening {
    tagName: string;
    openingEndIndex: number;
    bodyIndentColumns: number;
    hasBody: boolean;
}

const ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]+|$)/;
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;
const PIPE_TABLE_CELL_DELIMITER = /^\s*:?-{3,}:?\s*$/;
const GRID_TABLE_BORDER = /^ {0,3}\+(?:[-=:]+\+)+[ \t]*$/;
const GRID_TABLE_ROW = /^ {0,3}\|/;
const FENCED_DIV_OPENING = /^ {0,3}:{3,}[ \t]*(?:\{[^}]*\}|[^ \t:{}][^ \t{}]*)[ \t]*$/;
const LINE_BLOCK = /^ {0,3}\|(?:[ \t]|$)/;
const RAW_TEX_ENVIRONMENT = /^ {0,3}\\begin\{([^}]+)\}/;
const HTML_BLOCK_BOUNDARY = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|search|section|style|summary|table|tbody|td|textarea|tfoot|th|thead|title|tr|track|ul)(?:[ \t]|\/?>|$)/i;

export function isSetextHeading(
    lines: string[],
    paragraphStartIndex: number,
    index: number
): boolean {
    return paragraphStartIndex === index - 1 &&
        SETEXT_UNDERLINE.test(getPandocContainerContent(lines[index]));
}

export function isStandaloneBlock(lines: string[], index: number, content: string): boolean {
    return ATX_HEADING.test(content) ||
        isPandocThematicBreak(content) ||
        FENCED_DIV_OPENING.test(content) ||
        isLineBlock(content) ||
        isHtmlBlockBoundary(content) ||
        isPipeTableDelimiter(lines, index, content) ||
        /^ {4}|^\t/.test(content);
}

export function isYamlMetadataStart(
    lines: string[],
    index: number,
    content: string
): boolean {
    if (index !== 0 || !/^---[ \t]*$/.test(content)) {
        return false;
    }

    const closingIndex = lines.findIndex((line, lineIndex) =>
        lineIndex > index && /^(?:---|\.\.\.)[ \t]*$/.test(getPandocContainerContent(line))
    );
    return closingIndex > index + 1;
}

export function getRawTexEnvironmentOpening(
    lines: string[],
    index: number,
    content: string
): string | null {
    return getRawTexEnvironmentEndIndex(lines, index, content) === null
        ? null
        : content.match(RAW_TEX_ENVIRONMENT)?.[1] ?? null;
}

/** Find the line which closes the environment opened by `content`, the line at `index`. */
export function getRawTexEnvironmentEndIndex(
    lines: string[],
    index: number,
    content: string
): number | null {
    const environment = content.match(RAW_TEX_ENVIRONMENT)?.[1];
    if (!environment) {
        return null;
    }
    const end = LineSearch.of(lines).findEnvironmentEnd(environment, index);
    return end < 0 ? null : end;
}

export function isFencedDivOpening(content: string): boolean {
    return FENCED_DIV_OPENING.test(content);
}

export function isFencedDivClosing(content: string): boolean {
    return /^ {0,3}:{3,}[ \t]*$/.test(content);
}

export function isLineBlock(content: string): boolean {
    return LINE_BLOCK.test(content);
}

export function isLineBlockContinuation(content: string): boolean {
    return /^[ \t]+\S/.test(content);
}

export function isPipeTableDelimiter(
    lines: string[],
    index: number,
    content: string
): boolean {
    if (index === 0 || !getPandocContainerContent(lines[index - 1]).includes('|')) {
        return false;
    }

    const row = content.trim().replace(/^\|/, '').replace(/\|$/, '');
    const cells = row.split('|');
    return cells.length > 0 && cells.every(cell => PIPE_TABLE_CELL_DELIMITER.test(cell));
}

export function getPipeTableEndIndex(lines: string[], delimiterIndex: number): number {
    let endIndex = delimiterIndex;
    for (let index = delimiterIndex + 1; index < lines.length; index++) {
        const content = getPandocContainerContent(lines[index]);
        if (isBlankContainerLine(content) || !content.includes('|')) {
            break;
        }
        endIndex = index;
    }
    return endIndex;
}

export function getStandaloneOpaqueBlockEndIndex(
    lines: string[],
    index: number,
    content: string
): number | null {
    return getRawHtmlBlockEndIndex(lines, index, content) ??
        getRawTexCommandBlockEndIndex(lines, index) ??
        getGridTableEndIndex(lines, index, content);
}

function getGridTableEndIndex(
    lines: string[],
    startIndex: number,
    content: string
): number | null {
    if (!GRID_TABLE_BORDER.test(content)) {
        return null;
    }

    const search = LineSearch.of(lines);
    const found = search.find('grid table end', startIndex + 1, candidate =>
        !GRID_TABLE_ROW.test(candidate) && !GRID_TABLE_BORDER.test(candidate));
    const end = found < 0 ? lines.length : found;
    const row = search.find('grid table row', startIndex + 1, candidate =>
        GRID_TABLE_ROW.test(candidate));
    if (row < 0 || row >= end) {
        return null;
    }
    let lastBorderIndex = end - 1;
    while (lastBorderIndex > startIndex && !GRID_TABLE_BORDER.test(search.content(lastBorderIndex))) {
        lastBorderIndex--;
    }
    return lastBorderIndex > startIndex ? lastBorderIndex : null;
}

export function getRawHtmlBlockEndIndex(
    lines: string[],
    startIndex: number,
    content: string
): number | null {
    if (/^ {0,3}<!--/.test(content)) {
        return findClosingLine(lines, startIndex, '-->');
    }
    if (/^ {0,3}<\?/.test(content)) {
        return findClosingLine(lines, startIndex, '?>');
    }
    const rawTag = content.match(/^ {0,3}<(script|pre|style|textarea)(?:[ \t]|>|$)/i)?.[1];
    return rawTag
        ? findClosingLine(lines, startIndex, `</${rawTag}>`, true)
        : null;
}

function findClosingLine(
    lines: string[],
    startIndex: number,
    closingText: string,
    caseInsensitive: boolean = false
): number {
    const found = LineSearch.of(lines).findText(closingText, startIndex, caseInsensitive);
    return found < 0 ? lines.length - 1 : found;
}

export function getBlockQuoteDepth(line: string): number {
    let depth = 0;
    for (let end = getQuoteMarkerEnd(line, 0); end >= 0; end = getQuoteMarkerEnd(line, end)) {
        depth++;
    }
    return depth;
}

/** Strip at most `depth` leading block-quote container markers from a source line. */
export function stripBlockQuoteDepth(line: string, depth: number): string {
    let offset = 0;
    for (let level = 0; level < depth; level++) {
        const end = getQuoteMarkerEnd(line, offset);
        if (end < 0) {
            break;
        }
        offset = end;
    }
    return line.slice(offset);
}

export function isBlankContainerLine(content: string): boolean {
    return /^[ \t]*$/.test(content);
}

export function isHtmlBlockBoundary(content: string): boolean {
    return HTML_BLOCK_BOUNDARY.test(content);
}

/**
 * rawHtmlBlocks consumes the first body's indentation and repeats that removal
 * at subsequent block entries, not on paragraph/list continuation lines.
 * Native divs, comments, and balanced verbatim elements use other productions.
 */
export function getRawHtmlContainerOpening(
    lines: string[],
    index: number,
    content: string = getPandocContainerContent(lines[index] ?? '')
): RawHtmlContainerOpening | null {
    const name = content.match(/^<([?]?[A-Za-z][\w:-]*)(?=[ \t\n/>?]|$)/)?.[1];
    if (!name || (!name.startsWith('?') && !isHtmlBlockBoundary(content)) ||
        /^(?:div|pre|script|style|textarea)$/i.test(name)) {
        return null;
    }
    const opening = findOpeningTagEnd(lines, index, content);
    // Inline body text needs no indentation adjustment on the next line.
    if (!opening || /\bmarkdown\s*=\s*["']?0\b/.test(opening.source)) {
        return null;
    }
    const nextContent = getPandocContainerContent(lines[opening.endIndex + 1] ?? '');
    const indentation = nextContent.match(/^[ \t]*/)?.[0] ?? '';
    return {
        tagName: name.toLowerCase(),
        openingEndIndex: opening.endIndex,
        bodyIndentColumns: getIndentColumns(indentation),
        hasBody: !/\/>[ \t]*$/.test(opening.source) &&
            !/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(name)
    };
}

function findOpeningTagEnd(
    lines: string[],
    startIndex: number,
    firstLine: string
): { endIndex: number; source: string } | null {
    const { isWholeLine, quote } = readTag(firstLine, '');
    if (isWholeLine !== null) {
        return isWholeLine ? { endIndex: startIndex, source: firstLine } : null;
    }
    const endIndex = LineSearch.of(lines).findTagEnd(startIndex + 1, quote);
    return endIndex < 0 ? null : {
        endIndex,
        source: [firstLine, ...lines.slice(startIndex + 1, endIndex + 1).map(getPandocContainerContent)]
            .join('\n')
    };
}

export function getFenceOpening(
    lines: string[],
    index: number,
    content: string
): FenceState | null {
    const match = content.match(/^( {0,3})(`{3,}|~{3,})(.*)$/);
    if (!match || (match[2][0] === '`' && match[3].includes('`'))) {
        return null;
    }

    const fence = {
        character: match[2][0] as '`' | '~',
        length: match[2].length,
        indentColumns: match[1].length
    };
    return findFenceClosing(lines, index, fence) === null ? null : fence;
}

/** Find the line which closes the fence opened at `index`. */
export function findFenceClosing(
    lines: string[],
    index: number,
    fence: FenceState
): number | null {
    const closing = LineSearch.of(lines).find(
        `fence ${fence.character.repeat(fence.length)}`,
        index + 1,
        content => isFenceClosing(content, fence)
    );
    return closing < 0 ? null : closing;
}

export function getIndentedBacktickCodeSpan(
    lines: string[],
    index: number,
    content: string = getPandocContainerContent(lines[index] ?? '')
): IndentedBacktickCodeSpan | null {
    const opening = content.match(/^ {1,3}(`{3,})(.*)$/);
    if (!opening) {
        return null;
    }

    const delimiterLength = opening[1].length;
    const closing = findCodeClosingOnLaterLine(lines, index, delimiterLength);
    if (!closing) {
        return null;
    }
    const contentLines = [
        opening[2],
        ...lines.slice(index + 1, closing.lineIndex).map(getPandocContainerContent),
        getPandocContainerContent(lines[closing.lineIndex]).slice(0, closing.offset)
    ];
    return {
        endIndex: closing.lineIndex,
        text: contentLines.join('\n').replace(/\r?\n/g, ' ').trim()
    };
}

/** Return the closing line of an inline code span that crosses a line boundary. */
export function getMultilineBacktickCodeSpanEndIndex(
    lines: string[],
    index: number,
    content: string = getPandocContainerContent(lines[index] ?? '')
): number | null {
    let openingOffset = 0;
    while (openingOffset < content.length) {
        const opening = findNextBacktickRun(content, openingOffset);
        if (!opening) {
            return null;
        }

        const closingOffset = findExactBacktickRun(content.slice(opening.end), opening.length);
        if (closingOffset !== null) {
            openingOffset = opening.end + closingOffset + opening.length;
            continue;
        }
        const closing = findCodeClosingOnLaterLine(lines, index, opening.length);
        if (closing) {
            return closing.lineIndex;
        }
        openingOffset = opening.end;
    }

    return null;
}

function findNextBacktickRun(
    content: string,
    startOffset: number
): { end: number; length: number } | null {
    for (let offset = startOffset; offset < content.length; offset++) {
        if (content[offset] !== '`' || content[offset - 1] === '`' ||
            isBackslashEscaped(content, offset)) {
            continue;
        }
        let end = offset + 1;
        while (content[end] === '`') {
            end++;
        }
        return { end, length: end - offset };
    }
    return null;
}

/** Find the end of inline code in the paragraph of a line which does not contain it. */
function findCodeClosingOnLaterLine(
    lines: string[],
    openingLineIndex: number,
    delimiterLength: number
): { lineIndex: number; offset: number } | null {
    const search = LineSearch.of(lines);
    const lineIndex = search.find(`backticks ${delimiterLength}`, openingLineIndex + 1, content =>
        findExactBacktickRun(content, delimiterLength) !== null);
    if (lineIndex < 0 || lineIndex >= search.findBlank(openingLineIndex + 1)) {
        return null;
    }
    const offset = findExactBacktickRun(search.content(lineIndex), delimiterLength);
    return offset === null ? null : { lineIndex, offset };
}

function isBackslashEscaped(content: string, offset: number): boolean {
    let slashCount = 0;
    for (let index = offset - 1; index >= 0 && content[index] === '\\'; index--) {
        slashCount++;
    }
    return slashCount % 2 === 1;
}

function findExactBacktickRun(content: string, length: number): number | null {
    for (let start = content.indexOf('`'); start >= 0;) {
        let end = start + 1;
        while (content[end] === '`') {
            end++;
        }
        if (end - start === length) {
            return start;
        }
        start = content.indexOf('`', end);
    }
    return null;
}

export function isFenceClosing(content: string, fence: FenceState): boolean {
    const match = content.match(fence.character === '`'
        ? /^ {0,3}(`+)([ \t]*)$/
        : /^ {0,3}(~+)([ \t]*)$/);
    return Boolean(match && match[1].length >= fence.length);
}
