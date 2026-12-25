import { EditorSelection } from '@codemirror/state';
import {
    formatOrderedListMarker,
    isOrderedMarkerStyleAvailable,
    parseOrderedListMarker
} from '../../../shared/utils/orderedListMarkers';
import { renumberOrderedGroup } from '../utils/orderedSiblingRenumbering';
import { dispatchListEdit, getPosition } from '../utils/listEdit';
import {
    formatMarkerPrefix,
    formatNonOrderedMarker,
    getInsertedTaskState,
    getInsertedMarkerCursorOffset,
    parseStructuralListItem,
    resolveListOwnerAtLine,
    StandardListMarkerType
} from '../utils/standardListStructure';
import { NewListItemConfig } from '../types';

/**
 * Handles non-empty list items by creating a new list item.
 *
 * @param config - Configuration for new list item insertion
 * @returns True if handled successfully
 */
export function handleNonEmptyListItem(config: Omit<NewListItemConfig, 'markerInfo'>): boolean {
    const lines = config.view.state.doc.toString().split('\n');
    return insertNewStandardListItem(config, lines, config.currentLine.line.number - 1);
}

function insertNewStandardListItem(
    config: Omit<NewListItemConfig, 'markerInfo'>,
    allLines: string[],
    currentLineIndex: number
): boolean {
    const { view, currentLine, settings } = config;
    const markerInfo = getNextStandardListMarker(currentLine.lineText, allLines, currentLineIndex, settings);
    if (!markerInfo) {
        return false;
    }

    const ownerContext = resolveListOwnerAtLine(allLines, currentLineIndex, settings);
    if (!ownerContext || ownerContext.owner.lineIndex !== currentLineIndex) {
        return false;
    }

    const state = view.state;
    const { line, selection } = currentLine;
    const insertPos = selection.from === line.to ? selection.from : line.to;
    const spaces = markerInfo.spaces || ' ';
    const insertedLine = `${markerInfo.indent}${markerInfo.marker}${spaces}`;

    if (ownerContext.owner.markerType.kind !== 'ordered') {
        const insertText = `\n${insertedLine}`;
        view.dispatch(state.update({
            changes: {
                from: insertPos,
                to: insertPos,
                insert: insertText
            },
            selection: EditorSelection.cursor(
                insertPos + 1 + getInsertedMarkerCursorOffset(insertedLine, ownerContext.owner.markerType)
            )
        }));
        return true;
    }

    const insertedLineIndex = currentLineIndex + 1;
    const nextLines = [...allLines];
    nextLines.splice(insertedLineIndex, 0, insertedLine);

    if (settings.autoRenumberLists && ownerContext.owner.markerType.kind === 'ordered') {
        renumberOrderedGroup(nextLines, insertedLineIndex, {
            depth: ownerContext.owner.depth,
            parentLineIndex: ownerContext.owner.parentLineIndex,
            markerType: ownerContext.owner.markerType
        }, settings);
    }

    const cursorOffset = getInsertedMarkerCursorOffset(
        nextLines[insertedLineIndex], ownerContext.owner.markerType);
    dispatchListEdit(
        view,
        nextLines,
        EditorSelection.cursor(getPosition(nextLines, insertedLineIndex, cursorOffset)),
        insertedLineIndex
    );

    return true;
}

function getNextStandardListMarker(
    lineText: string,
    allLines: string[],
    currentLineIndex: number,
    settings: NewListItemConfig['settings']
): NewListItemConfig['markerInfo'] | null {
    const standardItem = parseStructuralListItem(lineText, settings);
    if (!standardItem) {
        return null;
    }

    if (standardItem.kind === 'unordered') {
        return {
            marker: standardItem.marker,
            indent: standardItem.indent,
            spaces: getInsertedSpaces(standardItem)
        };
    }

    if (
        standardItem.kind === 'hash' ||
        standardItem.kind === 'example' ||
        standardItem.kind === 'custom-label' ||
        standardItem.kind === 'definition'
    ) {
        return {
            marker: formatNonOrderedMarker(getNonOrderedMarkerType(standardItem)),
            indent: standardItem.indent,
            spaces: getInsertedSpaces(standardItem)
        };
    }

    const ordered = parseOrderedListMarker(lineText, allLines, currentLineIndex);
    if (!ordered) {
        return null;
    }

    if (!isOrderedMarkerStyleAvailable(ordered.style, settings)) {
        return null;
    }

    const ordinal = settings.autoRenumberLists
        ? ordered.ordinal + 1
        : ordered.ordinal;

    const marker = formatOrderedListMarker(ordered.style, ordinal);
    const markerType: StandardListMarkerType = {
        kind: 'ordered',
        style: ordered.style,
        taskState: standardItem.taskState
    };

    return {
        marker,
        indent: ordered.indent,
        spaces: formatMarkerPrefix(
            marker,
            markerType,
            getInsertedTaskState(markerType)
        ).slice(marker.length)
    };
}

function getInsertedSpaces(
    item: NonNullable<ReturnType<typeof parseStructuralListItem>>
): string {
    return item.taskState === null ? item.spaces || ' ' : ' [ ] ';
}

function getNonOrderedMarkerType(
    item: NonNullable<ReturnType<typeof parseStructuralListItem>>
): Exclude<StandardListMarkerType, { kind: 'ordered' }> {
    if (item.kind === 'unordered') {
        return { kind: 'unordered', marker: item.marker, taskState: item.taskState };
    }

    if (item.kind === 'hash') {
        return { kind: 'hash', marker: item.marker, taskState: item.taskState };
    }

    if (item.kind === 'example') {
        return { kind: 'example', taskState: item.taskState };
    }

    if (item.kind === 'custom-label') {
        return { kind: 'custom-label', taskState: null };
    }

    return { kind: 'definition', marker: item.marker as ':' | '~', taskState: null };
}
