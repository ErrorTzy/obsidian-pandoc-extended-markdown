import { BracketSyntax, LinePosition, LineSearch } from './lineSearch';
import { getPandocContainerContent } from './pandocListMarkers';

const LABEL: BracketSyntax = { opening: '[', closing: ']' };
const DESTINATION: BracketSyntax = { opening: '<', closing: '>' };
const TITLE: BracketSyntax = { opening: '(', closing: ')' };
const ATTRIBUTES: BracketSyntax = { opening: '{', closing: '}' };

/**
 * Recognize the complete referenceKey production, not just `[label]:`.
 * Pandoc accepts a destination, title, and attributes on separate lines, but
 * any unconsumed text after a recognized title/attribute invalidates the key.
 */
export function getReferenceDefinitionEndIndex(
    lines: string[],
    startIndex: number
): number | null {
    const firstLine = getPandocContainerContent(lines[startIndex] ?? '');
    const labelStart = firstLine.match(/^ {0,3}(?=\[)/)?.[0].length;
    if (labelStart === undefined || firstLine[labelStart + 1] === '^') {
        return null;
    }
    const reader = new ReferenceReader(lines, startIndex, firstLine);
    const label = reader.readBrackets({ line: startIndex, offset: labelStart }, LABEL);
    if (label?.line !== startIndex || reader.read(label) !== ':') {
        return null;
    }
    const start = reader.skipOptionalNewline({ line: startIndex, offset: label.offset + 1 });
    if (reader.read(start) === '[') {
        return null;
    }
    let end = reader.readDestination(start);
    if (!end) {
        return null;
    }
    end = reader.readTitle(reader.skipOptionalNewline(end)) ?? end;
    const attributes = reader.skipOptionalNewline(end);
    if (reader.read(attributes) === '{') {
        end = reader.readBrackets(attributes, ATTRIBUTES) ?? end;
    }
    end = reader.skipHorizontalSpace(end);
    return reader.isLineEnd(end) ? end.line : null;
}

/** Reads the paragraph of a definition, but only as many of its lines as needed. */
class ReferenceReader {
    private readonly search: LineSearch;
    /** The blank line, or end of the text, after the paragraph. */
    private readonly end: number;

    constructor(
        lines: string[],
        private readonly startIndex: number,
        private readonly firstLine: string
    ) {
        this.search = LineSearch.of(lines);
        this.end = this.search.findBlank(startIndex + 1);
    }

    read({ line, offset }: LinePosition): string | undefined {
        return this.getContent(line)[offset];
    }

    isLineEnd({ line, offset }: LinePosition): boolean {
        return offset >= this.getContent(line).length;
    }

    readBrackets(start: LinePosition, syntax: BracketSyntax): LinePosition | null {
        return this.search.findBracketEnd(start, this.getContent(start.line), syntax, this.end);
    }

    readDestination(start: LinePosition): LinePosition | null {
        if (this.read(start) === '<') {
            return this.readBrackets(start, DESTINATION);
        }
        let position = start;
        while (!this.isLineEnd(position)) {
            const token = this.skipHorizontalSpace(position);
            if (this.isLineEnd(token) || this.readTitle(token) || this.read(token) === '[' ||
                (this.read(token) === '{' && this.readBrackets(token, ATTRIBUTES))) {
                return position;
            }
            position = this.skipToken(token);
        }
        return position;
    }

    readTitle(start: LinePosition): LinePosition | null {
        const opening = this.read(start);
        if (opening === '(') {
            return this.readBrackets(start, TITLE);
        }
        if (opening !== '"' && opening !== "'") {
            return null;
        }
        const end = findClosingQuote(this.getContent(start.line), start.offset + 1, opening);
        if (end >= 0) {
            return { line: start.line, offset: end };
        }
        const line = this.search.find(`title ${opening}`, start.line + 1, content =>
            findClosingQuote(content, 0, opening) >= 0);
        return line < 0 || line >= this.end
            ? null
            : { line, offset: findClosingQuote(this.getContent(line), 0, opening) };
    }

    skipHorizontalSpace({ line, offset }: LinePosition): LinePosition {
        const content = this.getContent(line);
        while (content[offset] === ' ' || content[offset] === '\t') {
            offset++;
        }
        return { line, offset };
    }

    skipOptionalNewline(start: LinePosition): LinePosition {
        const position = this.skipHorizontalSpace(start);
        return this.isLineEnd(position) && position.line + 1 < this.end
            ? this.skipHorizontalSpace({ line: position.line + 1, offset: 0 })
            : position;
    }

    private skipToken({ line, offset }: LinePosition): LinePosition {
        let content = this.getContent(line);
        while (offset < content.length && content[offset] !== ' ' && content[offset] !== '\t') {
            offset += content[offset] === '\\' ? 2 : 1;
            if (offset > content.length) {
                // The backslash escaped the end of its line, if the paragraph has another.
                if (line + 1 >= this.end) {
                    return { line, offset: content.length };
                }
                line++;
                offset = 0;
                content = this.getContent(line);
            }
        }
        return { line, offset };
    }

    private getContent(line: number): string {
        return line === this.startIndex ? this.firstLine : this.search.content(line);
    }
}

/** Get the offset after the quote which ends a title, or -1. */
function findClosingQuote(content: string, start: number, quote: string): number {
    for (let offset = start; offset < content.length; offset++) {
        if (content[offset] === '\\') {
            offset++;
        } else if (content[offset] === quote && !/[\p{L}\p{N}]/u.test(content[offset + 1] ?? '')) {
            return offset + 1;
        }
    }
    return -1;
}
