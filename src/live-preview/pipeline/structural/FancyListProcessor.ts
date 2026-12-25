import { Line } from '@codemirror/state';
import { StructuralResult, ProcessingContext } from '../types';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import {
    isPluginOwnedOrderedListItem,
    resolveOrderedListItem,
    splitOrderedMarker
} from '../../../shared/utils/orderedListMarkers';
import {
    getListIndentColumns,
    parseStandardListItem,
    parseTaskCheckboxPrefix
} from '../../../shared/utils/listContext';
import { FancyListMarkerWidget } from '../../widgets';
import { BaseStructuralProcessor } from './BaseStructuralProcessor';

/**
 * Processes fancy lists (A., i., etc.) - only handles structural elements
 */
export class FancyListProcessor extends BaseStructuralProcessor {
    name = 'fancy-list';
    priority = 20;

    canProcess(line: Line, context: ProcessingContext): boolean {
        if (!isSyntaxFeatureEnabled(context.settings, 'enableFancyLists')) {
            return false;
        }

        const item = getResolvedOrderedListItem(line, context);

        return item !== null && isPluginOwnedOrderedListItem(item);
    }

    process(line: Line, context: ProcessingContext): StructuralResult {
        const item = getResolvedOrderedListItem(line, context);

        if (!item || !isPluginOwnedOrderedListItem(item)) {
            return { decorations: [] };
        }

        // Check if this list item is in an invalid block
        if (this.isInvalidPandocListLine(line, context)) {
            return { decorations: [] };
        }

        const standardItem = parseStandardListItem(line.text);
        if (!standardItem) {
            return { decorations: [] };
        }

        const { indent, marker } = standardItem;
        const { numeral, delimiter } = splitOrderedMarker(marker);
        const afterMarker = line.text.slice(indent.length + marker.length);
        const markerContent = afterMarker.trimStart();
        const markerSpaces = afterMarker.slice(0, afterMarker.length - markerContent.length);
        const taskPrefix = parseTaskCheckboxPrefix(markerSpaces, markerContent);
        const renderedSpaces = taskPrefix?.leadingSpaces ?? markerSpaces;

        const markerStart = line.from + indent.length;
        const markerEnd = markerStart + marker.length + renderedSpaces.length;
        const checkboxStart = markerStart + marker.length + (taskPrefix?.checkboxOffset ?? 0);
        const contentStart = taskPrefix
            ? checkboxStart + 3 + taskPrefix.trailingSpaces.length
            : markerEnd;
        const listLevel = getListLevel(indent);

        // Create the widget for the marker
        const widget = new FancyListMarkerWidget(numeral, delimiter, context.view, markerStart, listLevel);

        // Use the base class method for standard list processing
        return this.processStandardList(
            line,
            context,
            markerStart,
            markerEnd,
            contentStart,
            widget,
            'fancy-list',
            listLevel,
            taskPrefix ? {
                checkboxStart,
                sourceCharacter: taskPrefix.sourceCharacter
            } : undefined
        );
    }
}

function getListLevel(indent: string): number {
    return Math.floor(getListIndentColumns(indent) / 4) + 1;
}

function getResolvedOrderedListItem(line: Line, context: ProcessingContext) {
    if (context.orderedListItemsByLine) {
        return context.orderedListItemsByLine.get(line.number) ?? null;
    }

    return resolveOrderedListItem(
        getContextLines(line, context),
        line.number - 1,
        context.settings
    );
}

function getContextLines(line: Line, context: ProcessingContext): string[] {
    const contextLine = line.number <= context.document.lines
        ? context.document.line(line.number).text
        : undefined;

    return contextLine === line.text
        ? context.documentLines || context.document.toString().split('\n')
        : [line.text];
}
