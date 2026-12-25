/** What the decorators of the different kinds of list items have in common. */
import type { Line, Range } from '@codemirror/state';
import type { EditorView, WidgetType } from '@codemirror/view';
import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';
import type { ListItem } from '../../document/documentLines';

import { Decoration } from '@codemirror/view';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { TaskCheckboxWidget } from '../../widgets/TaskCheckboxWidget';
import { showsSource } from '../selection';

const CHECKBOX_LENGTH = '[ ]'.length;

export type OrderedItemKind = 'hash' | 'example' | 'fancy';

/** Get what kind of an ordered item it is, or null for one which Obsidian renders. */
export function getOrderedItemKind({ marker, isNative }: ListItem): OrderedItemKind | null {
    if (marker.includes('#')) {
        return 'hash';
    }
    if (marker.includes('@')) {
        return 'example';
    }
    return isNative ? null : 'fancy';
}

/** Whether this plugin decorates an item, which depends on the settings. */
export function isDecorated(item: ListItem, settings: PandocExtendedMarkdownSettings): boolean {
    switch (item.kind) {
        case 'label':
            return true;
        case 'definition':
            return isSyntaxFeatureEnabled(settings, 'enableDefinitionLists');
        case 'bullet':
            return isSyntaxFeatureEnabled(settings, 'enableUnorderedListMarkerStyles');
        case 'ordered':
            switch (getOrderedItemKind(item)) {
                case 'hash':
                    return isSyntaxFeatureEnabled(settings, 'enableHashAutoNumber');
                case 'example':
                    return isSyntaxFeatureEnabled(settings, 'enableExampleLists');
                case 'fancy':
                    return isSyntaxFeatureEnabled(settings, 'enableFancyLists');
                case null:
                    return false;
            }
    }
}

export function decorateLine(line: Line, className: string, attributes?: Record<string, string>): Range<Decoration> {
    return Decoration.line({ class: className, attributes }).range(line.from);
}

/** Replace the marker of an item, unless the cursor is in it. */
export function replaceMarker(
    { from }: Line,
    { markerStart, markerEnd }: ListItem,
    widget: WidgetType,
    view: EditorView
): Range<Decoration>[] {
    return showsSource(view, from + markerStart, from + markerEnd, true)
        ? []
        : [Decoration.replace({ widget, inclusive: false }).range(from + markerStart, from + markerEnd)];
}

export function replaceCheckbox({ from }: Line, { checkbox }: ListItem, view: EditorView): Range<Decoration>[] {
    if (!checkbox) {
        return [];
    }
    const start = from + checkbox.start;
    const end = start + CHECKBOX_LENGTH;
    const widget = new TaskCheckboxWidget(checkbox.character);
    return showsSource(view, start, end)
        ? []
        : [Decoration.replace({ widget, inclusive: false }).range(start, end)];
}

/** Style the rest of a line. An empty one has nothing to style, which CodeMirror does not accept. */
export function markText({ from, to }: Line, start: number, className: string): Range<Decoration>[] {
    return from + start < to ? [Decoration.mark({ class: className }).range(from + start, to)] : [];
}
