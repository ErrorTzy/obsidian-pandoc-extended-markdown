import { LIST_MARKERS } from '../../../core/constants/listConstants';
import type { OrderedListMarkerStyle } from '../../../shared/types/orderedListTypes';
import type { TaskState } from '../../../shared/lists/listContext';
import {
    formatOrderedListMarker,
    type ParsedOrderedListMarker
} from '../../../shared/lists/orderedListMarkers';
import { getPandocOrderedMarkerSpacing } from '../../../shared/lists/pandocListMarkers';
import type { ListItem } from './listItem';

/** What the items at one depth of a list have in common: their marker, without number and label. */
export type MarkerType = OrderedMarkerType | {
    kind: Exclude<ListItem['kind'], 'ordered'>;
    marker: string;
    taskState: TaskState;
};

export interface OrderedMarkerType {
    kind: 'ordered';
    style: OrderedListMarkerStyle;
    taskState: TaskState;
}

/** Get the marker type of an item, or null if the number of an ordered one cannot be read. */
export function getMarkerType(
    { kind, marker, taskState }: ListItem,
    ordered: ParsedOrderedListMarker | null
): MarkerType | null {
    switch (kind) {
        case 'ordered':
            return ordered && { kind, style: ordered.style, taskState };
        case 'example':
            return { kind, marker: LIST_MARKERS.EXAMPLE_FULL, taskState };
        case 'custom-label':
            return { kind, marker: LIST_MARKERS.CUSTOM_LABEL_FULL, taskState };
        default:
            return { kind, marker, taskState };
    }
}

/** Whether two types have the same marker, no matter whether they are tasks. */
export function haveSameMarker(left: MarkerType, right: MarkerType): boolean {
    return left.kind === 'ordered'
        ? right.kind === 'ordered' && left.style === right.style
        : right.kind === left.kind && left.marker === right.marker;
}

/** Format a marker with the spaces and the checkbox after it. The ordinal is for ordered ones. */
export function formatMarker(
    markerType: MarkerType,
    ordinal: number,
    taskState: TaskState = markerType.taskState
): string {
    const marker = markerType.kind === 'ordered'
        ? formatOrderedListMarker(markerType.style, ordinal)
        : markerType.marker;
    const spaces = markerType.kind === 'ordered' ? getPandocOrderedMarkerSpacing(marker) : ' ';
    const checkbox = taskState === null ? '' : `[${taskState === 'checked' ? 'x' : ' '}] `;
    return `${marker}${spaces}${checkbox}`;
}

/** A new item is not checked, even if the type comes from an item which is. */
export function getNewTaskState(markerType: MarkerType): TaskState {
    return markerType.taskState && 'unchecked';
}

/** Get the offset for the cursor in the line of a new item: in its label, or else at its end. */
export function getNewItemCursorOffset(line: string, markerType: MarkerType): number {
    const closing = markerType.taskState !== null ? -1
        : markerType.kind === 'example' ? line.indexOf(LIST_MARKERS.EXAMPLE_END)
            : markerType.kind === 'custom-label' ? line.indexOf('}') : -1;
    return closing >= 0 ? closing : line.length;
}
