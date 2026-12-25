import { ListPatterns } from '../shared/patterns';
import { walkPandocBlocks } from '../shared/blocks/blockWalker';
import { createDocumentLines } from '../shared/document/documentTables';
import { PandocExtendedMarkdownSettings } from '../shared/types/settingsTypes';
import { createTableOptions } from '../shared/blocks/blockOptions';

export interface FormattingIssue {
    /** The number of the line, from 1. */
    line: number;
    message: string;
}

/** What the formatting depends on, by the index of the line. */
interface DocumentStructure {
    /** Lines with text, unlike those of code, properties, or math. */
    text: Set<number>;
    /** Lines of lists which are in no quote or other list, and of definitions. */
    inList: Set<number>;
    /** The first lines of the items of these lists. */
    items: Set<number>;
    /** The first lines of definitions, whose term is above them. */
    definitions: Set<number>;
}

const INTERRUPTING_LIST = 'List cannot interrupt a paragraph';
const TEXT_AFTER_LIST = 'Text after a list needs an empty line before it';
const TEXT_BEFORE_HEADING = 'Heading should have an empty line before it';
const TEXT_AFTER_HEADING = 'Heading should have an empty line after it';
const MARKER_SPACING = 'Capital letter list with period requires at least 2 spaces after marker';

const CAPITAL_LETTER_ITEM = /^(\s*[A-Z]\.) (?=\S)/;

/** Find what Pandoc does not read in the way it looks, and headings without space around them. */
export function checkPandocFormatting(
    text: string,
    settings: PandocExtendedMarkdownSettings
): FormattingIssue[] {
    const lines = text.split('\n');
    const spacedLines = addMarkerSpacing(lines, settings);
    const issues = [...findMissingBlankLines(spacedLines, settings)]
        .filter(([, message]) => message !== INTERRUPTING_LIST ||
            !settings.enableListsWithoutPrecedingBlankline)
        .map(([index, message]) => ({
            line: message === TEXT_AFTER_HEADING ? index : index + 1,
            message
        }));
    lines.forEach((line, index) => {
        if (line !== spacedLines[index]) {
            issues.push({ line: index + 1, message: MARKER_SPACING });
        }
    });
    return issues.sort((left, right) => left.line - right.line);
}

/** Add the blank lines and spaces which are missing. Everything else stays as it is. */
export function formatToPandocStandard(
    text: string,
    settings: PandocExtendedMarkdownSettings
): string {
    let lines = addMarkerSpacing(text.split('\n'), settings);
    // A blank line can end a list, so that what follows it becomes another block.
    for (
        let missing = findMissingBlankLines(lines, settings);
        missing.size > 0;
        missing = findMissingBlankLines(lines, settings)
    ) {
        lines = lines.flatMap((line, index) => missing.has(index) ? ['', line] : [line]);
    }
    return lines.join('\n');
}

/** Pandoc takes `A. x` for a name, unless there are two spaces. */
function addMarkerSpacing(lines: string[], settings: PandocExtendedMarkdownSettings): string[] {
    const { text } = readStructure(lines, settings);
    return lines.map((line, index) => text.has(index) ? line.replace(CAPITAL_LETTER_ITEM, '$1  ') : line);
}

/** Get the lines which need a blank one above them, with the reason. */
function findMissingBlankLines(
    lines: string[],
    settings: PandocExtendedMarkdownSettings
): Map<number, string> {
    const { text, inList, items, definitions } = readStructure(lines, settings);
    const isHeading = (index: number): boolean =>
        text.has(index) && ListPatterns.isHeading(lines[index]);
    const missing = new Map<number, string>();

    for (let index = 1; index < lines.length; index++) {
        const above = index - 1;
        if (!lines[above].trim() || !lines[index].trim()) {
            continue;
        }
        const isItem = items.has(index) || definitions.has(index);
        if (isHeading(index) && text.has(above)) {
            missing.set(index, TEXT_BEFORE_HEADING);
        } else if (isHeading(above) && (text.has(index) || isItem)) {
            missing.set(index, TEXT_AFTER_HEADING);
        } else if (items.has(index) && text.has(above) && !inList.has(above)) {
            missing.set(index, INTERRUPTING_LIST);
        } else if (!isItem && inList.has(above) && text.has(index) && !/^\s/.test(lines[index])) {
            missing.set(index, TEXT_AFTER_LIST);
        }
    }
    return missing;
}

function readStructure(lines: string[], settings: PandocExtendedMarkdownSettings): DocumentStructure {
    const structure: DocumentStructure = {
        text: new Set(),
        inList: new Set(),
        items: new Set(),
        definitions: new Set()
    };
    // Lists are found even where they interrupt a paragraph, to report exactly this.
    const options = { ...createTableOptions(settings), listsInterruptParagraphs: true };
    walkPandocBlocks(createDocumentLines(lines), options, {
        onInlines(container, start, end) {
            for (const { line } of container.lines.slice(start, end + 1)) {
                structure.text.add(line);
            }
        },
        onListItem(container, start, end, item) {
            if (container.depth > 0) {
                return;
            }
            const starts = item.inDefinition ? structure.definitions : structure.items;
            starts.add(container.lines[start].line);
            for (const { line } of container.lines.slice(start, end + 1)) {
                structure.inList.add(line);
            }
        }
    });
    return structure;
}
