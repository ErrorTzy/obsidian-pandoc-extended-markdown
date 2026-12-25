import { unwrapManText } from './manPageOptions';

/** Reads what the `Extension: …` sections of `man pandoc | col -b` say about each extension. */
export function parsePandocExtensionDescriptions(text: string): Record<string, string> {
    const lines = text.split(/\r?\n/);
    const descriptions: Record<string, string> = {};

    lines.forEach((line, index) => {
        const names = parseHeading(line);
        if (names.length === 0) return;

        const description = shortDescription(readParagraphs(lines.slice(index + 1)));
        for (const name of names) descriptions[name] = description;
    });

    return descriptions;
}

/** `Extension: superscript, subscript`, or `Extension: citations (org) ±` */
function parseHeading(line: string): string[] {
    const names = line.trim().match(/^Extension:\s+(.+?)(?:\s+±)?$/)?.[1];
    return names?.split(',').map(name => name.trim().replace(/\s+\([^)]*\)$/, '')).filter(Boolean) ?? [];
}

function readParagraphs(lines: string[]): string[] {
    const paragraphs: string[] = [];
    let isContinued = false;

    for (const line of lines) {
        if (endsDescription(line, paragraphs.length > 0)) break;
        const text = unwrapManText(line);
        if (text) paragraphs.push(isContinued ? unwrapManText(`${paragraphs.pop() ?? ''} ${text}`) : text);
        isContinued = text !== '';
    }

    return paragraphs;
}

function endsDescription(line: string, hasDescription: boolean): boolean {
    const isHeading = parseHeading(line).length > 0 || (hasDescription && /^\s{3}\S/.test(line));
    return isHeading ||
        /^(This extension can be enabled\/disabled for the following formats:|input formats|output formats|enabled by default in)$/i
            .test(line.trim());
}

/** The first paragraph. One which leads to an example, like “A list looks like this:”, needs that too. */
function shortDescription(paragraphs: string[]): string {
    const [first = ''] = paragraphs;
    let count = /[.!?)]$/.test(first) ? 1 : 2;
    // The section about pandoc_title_block goes on after its example with “it will be parsed as …”.
    if (first === 'If the file begins with a title block') count = 3;

    return paragraphs.slice(0, count).join(' ');
}
