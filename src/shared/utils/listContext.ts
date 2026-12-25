import { INDENTATION } from '../../core/constants';
import { PARENTHESIZED_MARKER } from '../patterns';

export type StandardListMarkerKind = 'ordered' | 'unordered';
export type TaskState = 'unchecked' | 'checked' | null;
export type ParsedTaskCheckboxPrefix = {
    spaces: string;
    content: string;
    taskState: Exclude<TaskState, null>;
    leadingSpaces: string;
    trailingSpaces: string;
    checkboxOffset: number;
    contentOffset: number;
    sourceCharacter: ' ' | 'x' | 'X';
};

export interface ParsedStandardListItem {
    kind: StandardListMarkerKind;
    indent: string;
    indentColumns: number;
    marker: string;
    spaces: string;
    content: string;
    taskState: TaskState;
    lineIndex?: number;
    lineText?: string;
}

const STANDARD_LIST_ITEM = new RegExp(
    String.raw`^(\s*)(${PARENTHESIZED_MARKER}|(?:\d+|[A-Za-z]+)[.)]|[-+*])(\s*)(.*)$`);
const UNORDERED_MARKER = /^[-+*]$/;
const TASK_CHECKBOX_PREFIX = /^(\s+)\[([ xX])\](?:(\s+)(.*))?$/;

export function getListIndentColumns(indent: string): number {
    let columns = 0;
    for (const character of indent) {
        columns += character === INDENTATION.TAB
            ? INDENTATION.TAB_SIZE - columns % INDENTATION.TAB_SIZE
            : 1;
    }
    return columns;
}

export function parseStandardListItem(line: string): ParsedStandardListItem | null {
    const match = line.match(STANDARD_LIST_ITEM);
    if (!match) {
        return null;
    }

    const [, indent, marker, spaces, content] = match;
    if (spaces.length === 0 && content.length > 0) {
        return null;
    }

    const taskPrefix = parseTaskCheckboxPrefix(spaces, content);

    return {
        kind: UNORDERED_MARKER.test(marker) ? 'unordered' : 'ordered',
        indent,
        indentColumns: getListIndentColumns(indent),
        marker,
        spaces: taskPrefix?.spaces ?? spaces,
        content: taskPrefix?.content ?? content,
        taskState: taskPrefix?.taskState ?? null
    };
}

export function parseTaskCheckboxPrefix(
    markerSpaces: string,
    content: string
): ParsedTaskCheckboxPrefix | null {
    const match = `${markerSpaces}${content}`.match(TASK_CHECKBOX_PREFIX);
    if (!match) {
        return null;
    }

    const leadingSpaces = match[1];
    const sourceCharacter = match[2] as ParsedTaskCheckboxPrefix['sourceCharacter'];
    const trailingSpaces = match[3] ?? '';
    const taskState = sourceCharacter.toLowerCase() === 'x' ? 'checked' : 'unchecked';
    return {
        spaces: `${leadingSpaces}[${taskState === 'checked' ? 'x' : ' '}]${trailingSpaces}`,
        content: match[4] ?? '',
        taskState,
        leadingSpaces,
        trailingSpaces,
        checkboxOffset: leadingSpaces.length,
        contentOffset: leadingSpaces.length + 3 + trailingSpaces.length,
        sourceCharacter
    };
}

export function stripTaskCheckboxFromContent(content: string): string {
    return parseTaskCheckboxPrefix(' ', content)?.content ?? content;
}
