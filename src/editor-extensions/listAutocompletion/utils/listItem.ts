import { EXAMPLE_LABEL } from '../../../shared/lists/markerPatterns';
import {
    PandocExtendedMarkdownSettings,
    isCustomLabelListsEnabled,
    isSyntaxFeatureEnabled
} from '../../../shared/types/settingsTypes';
import { getIndentColumns } from '../../../shared/blocks/indentation';
import {
    parseStandardListItem,
    ParsedStandardListItem,
    parseTaskCheckboxPrefix
} from '../../../shared/lists/listContext';

type ExtendedItemKind = 'hash' | 'example' | 'custom-label' | 'definition';

/** A line which starts a list item of any kind. Its spaces include the checkbox of a task. */
export interface ListItem extends Omit<ParsedStandardListItem, 'kind'> {
    kind: ParsedStandardListItem['kind'] | ExtendedItemKind;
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

const DECIMAL_MARKER = /^\d+[.)]$/;

/** Read a line as a list item, unless the syntax of its marker is disabled. */
export function parseListItem(
    line: string,
    settings: PandocExtendedMarkdownSettings
): ListItem | null {
    const standardItem = parseStandardListItem(line);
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
        const content = line.slice(prefix.length);
        const task = canBeTask ? parseTaskCheckboxPrefix(spaces, content) : null;
        return {
            kind,
            indent,
            indentColumns: getIndentColumns(indent),
            marker,
            spaces: task?.spaces ?? spaces,
            content: task?.content ?? content,
            taskState: task?.taskState ?? null
        };
    }

    return null;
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
