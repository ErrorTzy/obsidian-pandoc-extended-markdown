import { Notice } from 'obsidian';
import type { PandocExtendedMarkdownSettings } from '../../../core/settings';
import {
    isOrderedMarkerStyleAvailable,
    ParsedMarkerCache,
    parseOrderedListMarker
} from '../../../shared/utils/orderedListMarkers';
import { parseStructuralListItem } from './standardListStructure';

const NOTICE_TIMEOUT_MS = 8000;

export function showListAutocompletionError(context: string, lineNumber?: number): boolean {
    const lineSuffix = lineNumber === undefined ? '' : ` at line ${lineNumber}`;
    new Notice(
        `Pandoc Extended Markdown: list autocompletion failed${lineSuffix}. ${context}`,
        NOTICE_TIMEOUT_MS
    );

    return true;
}

export function isEnabledStandardListLine(
    lineText: string,
    lines: string[],
    lineIndex: number,
    settings: PandocExtendedMarkdownSettings,
    markers?: ParsedMarkerCache
): boolean {
    const item = parseStructuralListItem(lineText, settings);
    if (!item) {
        return false;
    }

    if (item.kind !== 'ordered') {
        return true;
    }

    const ordered = parseOrderedListMarker(lineText, lines, lineIndex, markers);
    return !!ordered && isOrderedMarkerStyleAvailable(ordered.style, settings);
}

/** Whether one of some lines is a list item, or is indented below one without a blank line. */
export function hasEnabledStandardListOwnerCandidate(
    lines: string[],
    startIndex: number,
    settings: PandocExtendedMarkdownSettings,
    endIndex = startIndex
): boolean {
    const markers: ParsedMarkerCache = new Map();
    let firstIndex = startIndex;
    while (firstIndex > 0 && lines[firstIndex - 1].trim()) {
        firstIndex--;
    }

    let hasPrecedingItem = false;
    for (let index = firstIndex; index <= endIndex; index++) {
        const line = lines[index] ?? '';
        if (!line.trim()) {
            hasPrecedingItem = false;
            continue;
        }

        const isItem = isEnabledStandardListLine(line, lines, index, settings, markers);
        if (index >= startIndex && (isItem || (hasPrecedingItem && /^\s/.test(line)))) {
            return true;
        }
        hasPrecedingItem ||= isItem;
    }

    return false;
}
