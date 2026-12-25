import { createOptionSpecs, parseOptionName } from './optionSpecs';
import type { OptionName } from './optionSpecs';
import type { OptionSpec } from '../types';

const OPTION_LINE = /^\s{5,}-/;
const HEADING_LINE = /^\s{3}\S/;

/** Reads the options from the output of `man pandoc | col -b`. */
export function parsePandocManPage(text: string): OptionSpec[] {
    const options: Array<{ names: OptionName[]; description: string[] }> = [];
    let description: string[] | undefined;

    for (const line of optionsSection(text)) {
        const names = parseSignature(line);
        if (names) {
            description = [];
            options.push({ names, description });
        } else if (HEADING_LINE.test(line)) {
            description = undefined;
        } else {
            description?.push(line);
        }
    }

    return options.flatMap(option => createOptionSpecs(option.names, joinParagraphs(option.description)));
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

/** The names in a line like `-f FORMAT, --from=FORMAT`. Prose which begins with an option has none. */
function parseSignature(line: string): OptionName[] | undefined {
    if (!OPTION_LINE.test(line)) return undefined;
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
