import { EditorView, KeyBinding } from '@codemirror/view';
import { EditorSelection } from '@codemirror/state';
import { getCurrentLineInfo } from '../utils/lineInfo';
import { detectListMarker } from '../utils/markerDetection';
import { handleEmptyListSpecialCases, handleEmptyListItem } from './emptyListHandler';
import { handleNonEmptyListItem } from './listItemHandler';
import { handleContinuationLine } from './continuationHandler';
import { formatOrderedListMarker } from '../../../shared/utils/orderedListMarkers';
import { dispatchListEdit, getPosition } from '../utils/listEdit';
import { renumberOrderedGroup } from '../utils/orderedSiblingRenumbering';
import {
    findExplicitChildBlock,
    findTargetParentLineIndex,
    formatMarkerPrefix,
    formatNonOrderedMarker,
    getInsertedTaskState,
    getInsertedMarkerCursorOffset,
    getPreviousSiblingOrdinal,
    resolveListOwnerAtLine,
    resolveMarkerTypeForDepth,
    StandardListMarkerType
} from '../utils/standardListStructure';
import {
    EmptyListHandlingConfig,
    ContinuationLineConfig,
    NewListItemConfig,
    SettingsProvider,
    resolveSettings
} from '../types';

/**
 * Creates the Enter key handler for list autocompletion.
 *
 * @param settings - Plugin settings
 * @returns KeyBinding for Enter key
 */
export function createEnterHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Enter',
        run: (view: EditorView): boolean => {
            if (!view.state.selection.main.empty) {
                return false;
            }

            const settings = resolveSettings(settingsProvider);
            // Get current line information
            const currentLine = getCurrentLineInfo(view);

            // Try to handle continuation line first
            const continuationConfig: ContinuationLineConfig = {
                view,
                currentLine,
                settings
            };

            if (handleContinuationLine(continuationConfig)) {
                return true;
            }

            if (handleEnterBeforeExplicitChildBlock(view, currentLine.line.number - 1, settings)) {
                return true;
            }

            // Original detection logic for when we're on a list item line
            const detection = detectListMarker(currentLine, view, settings);

            if (!detection.shouldHandleEnter) {
                return false; // Let default Enter handling take over
            }

            // Handle special cases for empty lists with cursor in specific positions
            if (detection.isEmptyExampleListSpecial || detection.isEmptyCustomLabelSpecial) {
                const state = view.state;
                const beforeCursor = state.doc.sliceString(currentLine.line.from, currentLine.selection.from);
                const afterCursor = state.doc.sliceString(currentLine.selection.from, currentLine.line.to);

            const specialConfig: EmptyListHandlingConfig = {
                view,
                currentLine,
                settings,
                beforeCursor,
                afterCursor
            };

                return handleEmptyListSpecialCases(specialConfig);
            }

            // Handle empty list items (dedent or remove)
            const emptyListConfig: EmptyListHandlingConfig = {
                view,
                currentLine,
                settings,
                beforeCursor: '',
                afterCursor: ''
            };

            if (handleEmptyListItem(emptyListConfig)) {
                return true;
            }

            // Handle non-empty list items (create new list item)
            const nonEmptyConfig: Omit<NewListItemConfig, 'markerInfo'> = {
                view,
                currentLine,
                settings
            };

            return handleNonEmptyListItem(nonEmptyConfig);
        }
    };
}

function handleEnterBeforeExplicitChildBlock(
    view: EditorView,
    lineIndex: number,
    settings: ReturnType<typeof resolveSettings>
): boolean {
    const state = view.state;
    const line = state.doc.line(lineIndex + 1);
    const lines = state.doc.toString().split('\n');
    const ownerContext = resolveListOwnerAtLine(lines, lineIndex, settings);
    if (!ownerContext || ownerContext.owner.lineIndex !== lineIndex) {
        return false;
    }

    const explicitChild = findExplicitChildBlock(
        lines, ownerContext.owner, settings, ownerContext.chunk.markers);
    if (!explicitChild) {
        return false;
    }

    const item = ownerContext.owner;
    const markerPrefixLength = item.indent.length + item.marker.length + item.spaces.length;
    const splitOffset = state.selection.main.from - line.from;
    const beforeCursor = line.text.slice(0, splitOffset);
    const afterCursor = line.text.slice(splitOffset);
    const isAtEnd = afterCursor.trim() === '';

    if (splitOffset < markerPrefixLength) {
        return false;
    }

    const insertedLine = !isAtEnd
        ? `${explicitChild.indent}${afterCursor}`
        : explicitChild.markerType
            ? `${explicitChild.indent}${formatMarkerForInsertedChild(
                explicitChild.markerType,
                ownerContext,
                settings
            )}`
            : explicitChild.indent;
    // The new line is the first one of the block, or a new item, which goes before the first one.
    const insertedLineIndex = isAtEnd ? explicitChild.lineIndex : lineIndex + 1;
    const nextLines = [...lines];
    nextLines[lineIndex] = beforeCursor;
    nextLines.splice(insertedLineIndex, 0, insertedLine);
    const isNewItem = isAtEnd && explicitChild.markerType !== null;
    if (settings.autoRenumberLists && isNewItem && explicitChild.markerType?.kind === 'ordered') {
        renumberOrderedGroup(nextLines, insertedLineIndex, {
            depth: ownerContext.owner.depth + 1,
            parentLineIndex: ownerContext.owner.lineIndex,
            markerType: explicitChild.markerType
        }, settings);
    }
    const cursorOffset = isNewItem && explicitChild.markerType
        ? getInsertedMarkerCursorOffset(nextLines[insertedLineIndex], explicitChild.markerType)
        : explicitChild.indent.length;

    dispatchListEdit(
        view,
        nextLines,
        EditorSelection.cursor(getPosition(nextLines, insertedLineIndex, cursorOffset)),
        insertedLineIndex
    );

    return true;
}

function formatMarkerForInsertedChild(
    explicitMarkerType: StandardListMarkerType,
    ownerContext: NonNullable<ReturnType<typeof resolveListOwnerAtLine>>,
    settings: ReturnType<typeof resolveSettings>
): string {
    const targetDepth = ownerContext.owner.depth + 1;
    const markerType = resolveMarkerTypeForDepth(
        ownerContext.chunk,
        ownerContext.owner.lineIndex + 1,
        targetDepth,
        settings,
        {
            explicitMarkerType,
            fallbackMarkerType: ownerContext.owner.markerType
        }
    );

    if (markerType.kind !== 'ordered') {
        return formatMarkerPrefix(
            formatNonOrderedMarker(markerType),
            markerType,
            getInsertedTaskState(markerType)
        );
    }

    const targetParentLineIndex = findTargetParentLineIndex(
        ownerContext.chunk,
        ownerContext.owner.lineIndex + 1,
        targetDepth
    ) ?? ownerContext.owner.lineIndex;
    const previousOrdinal = getPreviousSiblingOrdinal(
        ownerContext.chunk,
        ownerContext.owner.lineIndex + 1,
        targetDepth,
        markerType,
        targetParentLineIndex
    );
    const ordinal = settings.autoRenumberLists
        ? (previousOrdinal ?? 0) + 1
        : 1;

    return formatMarkerPrefix(
        formatOrderedListMarker(markerType.style, ordinal),
        markerType,
        getInsertedTaskState(markerType)
    );
}
