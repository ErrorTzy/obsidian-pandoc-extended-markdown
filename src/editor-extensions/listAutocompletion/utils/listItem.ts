import { EXAMPLE_LABEL, ORDERED_MARKER } from '../../../shared/lists/markerPatterns';
import {
    PandocExtendedMarkdownSettings,
    isCustomLabelListsEnabled,
    isSyntaxFeatureEnabled
} from '../../../shared/types/settingsTypes';
import { getIndentColumns } from '../../../shared/blocks/indentation';
import { TaskState, parseTaskCheckboxPrefix } from '../../../shared/lists/taskCheckbox';

type ExtendedItemKind = 'hash' | 'example' | 'custom-label' | 'definition';

/**
 * A line which starts a list item of any kind. Its spaces include the checkbox of a task.
 *
 * Keys read single lines instead of the blocks of `walkPandocBlocks`, as what is being written is
 * often no list for Pandoc yet, such as an item directly below text or with a wrong indentation.
 */
export interface ListItem {
    kind: 'ordered' | 'unordered' | ExtendedItemKind;
    indent: string;
    indentColumns: number;
    marker: string;
    spaces: string;
    content: string;
    taskState: TaskState;
}

interface ExtendedItemSyntax {
    kind: ExtendedItemKind;
    /** Matches the indentation, the marker, and the spaces after it. */
    pattern: RegExp;
    canBeTask: boolean;
    isEnabled: (settings: PandocExtendedMarkdownSettings) => boolean;
}

const EXTENDED_ITEMS: readonly ExtendedItemSyntax[] = [
    {
        kind: 'hash',
        pattern: /^(\s*)(\(#\)|#[.)])(\s+|$)/,
        canBeTask: true,
        isEnabled: settings => isSyntaxFeatureEnabled(settings, 'enableHashAutoNumber')
    },
    {
        kind: 'example',
        pattern: new RegExp(String.raw`^(\s*)(\(@(?:${EXAMPLE_LABEL})?\))(\s+|$)`, 'u'),
        canBeTask: true,
        isEnabled: settings => isSyntaxFeatureEnabled(settings, 'enableExampleLists')
    },
    {
        kind: 'custom-label',
        pattern: /^(\s*)(\{::[^}]*\})(\s+|$)/,
        canBeTask: false,
        isEnabled: isCustomLabelListsEnabled
    },
    {
        kind: 'definition',
        pattern: /^(\s*)([~:])(\s+|$)/,
        canBeTask: false,
        isEnabled: settings => isSyntaxFeatureEnabled(settings, 'enableDefinitionLists')
    }
];

const STANDARD_ITEM = new RegExp(String.raw`^(\s*)(${ORDERED_MARKER}|[-+*])(\s*)(.*)$`);
const UNORDERED_MARKER = /^[-+*]$/;
const DECIMAL_MARKER = /^\d+[.)]$/;

/** Read a line as a list item, unless the syntax of its marker is disabled. */
export function parseListItem(
    line: string,
    settings: PandocExtendedMarkdownSettings
): ListItem | null {
    const standardItem = parseStandardItem(line);
    if (standardItem) {
        const isFancy = standardItem.kind === 'ordered' && !DECIMAL_MARKER.test(standardItem.marker);
        return !isFancy || isSyntaxFeatureEnabled(settings, 'enableFancyLists') ? standardItem : null;
    }

    for (const { kind, pattern, canBeTask, isEnabled } of EXTENDED_ITEMS) {
        const match = line.match(pattern);
        if (!match || !isEnabled(settings)) {
            continue;
        }

        const [prefix, indent, marker, spaces] = match;
        return createItem({ kind, indent, marker, spaces, content: line.slice(prefix.length) }, canBeTask);
    }

    return null;
}

/** Read an item with a bullet, or with a number, letter, or Roman numeral. */
function parseStandardItem(line: string): ListItem | null {
    const match = line.match(STANDARD_ITEM);
    if (!match) {
        return null;
    }

    const [, indent, marker, spaces, content] = match;
    if (spaces === '' && content !== '') {
        return null;
    }
    const kind = UNORDERED_MARKER.test(marker) ? 'unordered' : 'ordered';
    return createItem({ kind, indent, marker, spaces, content }, true);
}

function createItem(
    item: Omit<ListItem, 'indentColumns' | 'taskState'>,
    canBeTask: boolean
): ListItem {
    const task = canBeTask ? parseTaskCheckboxPrefix(item.spaces, item.content) : null;
    return {
        ...item,
        indentColumns: getIndentColumns(item.indent),
        spaces: task?.spaces ?? item.spaces,
        content: task?.content ?? item.content,
        taskState: task?.taskState ?? null
    };
}

/** Get the offset in the line at which the text of an item starts. */
export function getContentOffset(item: ListItem): number {
    return item.indent.length + item.marker.length + item.spaces.length;
}

/** Whether the marker of an item has a place for a label, such as `(@)`. */
export function hasLabel({ kind }: ListItem): boolean {
    return kind === 'example' || kind === 'custom-label';
}

/** Whether an item has no text, and no label either, as something can refer to it. */
export function isEmptyItem(item: ListItem): boolean {
    return item.content === '' && (!hasLabel(item) || item.taskState !== null);
}

export function getLineIndent(line: string): string {
    return line.match(/^\s*/)?.[0] ?? '';
}
