import { createOptionSpecs, optionNames, parseOptionName } from './optionSpecs';
import type { OptionName } from './optionSpecs';
import type { OptionSpec } from '../types';

/** `col -b` writes a tab for the columns up to the next multiple of it. */
const TAB_WIDTH = 8;

/**
 * Reads the options from the output of `man pandoc | col -b`. How far the lines are indented depends
 * on the program which shows the manual, so only their order counts: headings, then options, then
 * descriptions. A description can have a line which looks like an option.
 */
export function parsePandocManPage(text: string): OptionSpec[] {
    const lines = optionsSection(text).map(expandTabs);
    const optionIndent = indentOf(lines.find(line => parseSignature(line)) ?? '');
    const options: Array<{ names: OptionName[]; description: string[] }> = [];
    let description: string[] | undefined;

    for (const line of lines) {
        const indent = line.trim() === '' ? undefined : indentOf(line);
        const names = indent === optionIndent ? parseSignature(line) : undefined;
        if (names) {
            description = [];
            options.push({ names, description });
        } else if (indent !== undefined && indent < optionIndent) {
            description = undefined;
        } else {
            description?.push(line);
        }
    }

    return withoutRepeatedNames(options.flatMap(option => createOptionSpecs(option.names, joinParagraphs(option.description))));
}

/** Joins the words which `man` breaks at the end of a line. */
export function unwrapManText(text: string): string {
    return text
        .trim()
        .replace(/[\u00ad\u2010]\s+/g, '')
        .replace(/\s+/g, ' ');
}

function optionsSection(text: string): string[] {
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex(line => line.trim() === 'OPTIONS');
    const end = lines.findIndex((line, index) => index > start && line.trim() === 'EXIT CODES');
    return start < 0 ? lines : lines.slice(start + 1, end < 0 ? undefined : end);
}

function expandTabs(line: string): string {
    let expanded = '';
    for (const char of line) expanded += char === '\t' ? ' '.repeat(TAB_WIDTH - expanded.length % TAB_WIDTH) : char;
    return expanded;
}

function indentOf(line: string): number {
    return line.length - line.trimStart().length;
}

/** Two options with one name would not agree on what the name takes. */
function withoutRepeatedNames(options: OptionSpec[]): OptionSpec[] {
    const known = new Set<string>();
    return options.filter(option => {
        const names = optionNames(option);
        if (names.some(name => known.has(name))) return false;
        names.forEach(name => known.add(name));
        return true;
    });
}

/** The names in a line like `-f FORMAT, --from=FORMAT`. Prose which begins with an option has none. */
function parseSignature(line: string): OptionName[] | undefined {
    if (!line.trimStart().startsWith('-')) return undefined;
    // Not the comma in NUMBER[,NUMBER,...]
    const names = line.trim().split(/,\s+(?![^[]*\])/).map(parseOptionName);
    return names.every((name): name is OptionName => name !== undefined) ? names : undefined;
}

function joinParagraphs(lines: string[]): string {
    const paragraphs: string[] = [];
    let isContinued = false;

    for (const line of lines) {
        const text = unwrapManText(line).replace(/^•\s*/, '• ');
        if (text && isContinued && !text.startsWith('•')) {
            paragraphs.push(unwrapManText(`${paragraphs.pop() ?? ''} ${text}`));
        } else if (text) {
            paragraphs.push(text);
        }
        isContinued = text !== '';
    }

    return paragraphs.join('\n\n');
}
