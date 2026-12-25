import { EditorSelection } from '@codemirror/state';
import type { EditorView, KeyBinding } from '@codemirror/view';

import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';
import { resolveSettings, SettingsProvider } from '../types';
import {
    ChildBlock,
    findChildBlock,
    findOwner,
    ListOwner,
    SiblingGroup
} from '../utils/listChunk';
import { dispatchListEdit, getPosition } from '../utils/listEdit';
import { getContentOffset, getLineIndent, hasLabel, isEmptyItem } from '../utils/listItem';
import { formatMarker, getNewItemCursorOffset, getNewTaskState } from '../utils/markerType';
import { renumberSiblings } from '../utils/renumbering';
import { findVerbatimLines } from '../utils/verbatimLines';
import { resolveMarkerTypeAtDepth } from '../utils/targetMarkerType';
import { moveItems } from './moveItems';

/** Where Enter was pressed. */
interface EnterContext extends ListOwner {
    view: EditorView;
    settings: PandocExtendedMarkdownSettings;
    lines: string[];
    lineIndex: number;
    /** The offset of the cursor in the line. */
    offset: number;
}

interface NewLine {
    lineIndex: number;
    indent: string;
    text: string;
    /** The siblings of a new item, unless the line is just text. */
    siblings?: SiblingGroup;
}

/** Create the key binding of Enter. Its cases are in docs/list-editing.md. */
export function createEnterHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Enter',
        run: view => {
            const context = getEnterContext(view, resolveSettings(settingsProvider));
            if (!context) {
                return false;
            }

            const { lines, lineIndex, offset, node } = context;
            const childBlock = findChildBlock(lines, context);
            if (node.lineIndex !== lineIndex) {
                splitContinuationLine(context);
            } else if (childBlock && offset >= getContentOffset(node)) {
                splitAboveChildBlock(context, childBlock);
            } else if (isInEmptyLabel(context) || (isAtEnd(context) && isEmptyItem(node))) {
                leaveEmptyItem(context);
            } else if (isAtEnd(context)) {
                addSibling(context);
            } else {
                return false;
            }
            return true;
        }
    };
}

function getEnterContext(
    view: EditorView,
    settings: PandocExtendedMarkdownSettings
): EnterContext | null {
    const { doc, selection } = view.state;
    if (!selection.main.empty) {
        return null;
    }

    const line = doc.lineAt(selection.main.head);
    const lines = doc.toString().split('\n');
    const lineIndex = line.number - 1;
    const owner = findOwner(lines, lineIndex, settings, findVerbatimLines(lines, settings));
    return owner && { ...owner, view, settings, lines, lineIndex, offset: selection.main.head - line.from };
}

/** Whether the cursor is in `(@|)` or `{::|}`, and nothing follows. */
function isInEmptyLabel({ lines, lineIndex, offset }: EnterContext): boolean {
    const before = lines[lineIndex].slice(0, offset).trim();
    const after = lines[lineIndex].slice(offset).trim();
    return (before === '(@' && after === ')') || (before === '{::' && after === '}');
}

/** Whether no text follows the cursor. It can still be in the label, as in `(@a|) `. */
function isAtEnd({ node, lines, lineIndex, offset }: EnterContext): boolean {
    const markerEnd = node.indent.length + node.marker.length - (hasLabel(node) ? 1 : 0);
    const textAfter = lines[lineIndex].slice(Math.max(offset, getContentOffset(node)));
    return offset >= markerEnd && !textAfter.trim();
}

function splitContinuationLine(context: EnterContext): void {
    const { lines, lineIndex, offset } = context;
    const line = lines[lineIndex];
    insertLine(context, line.slice(0, offset), {
        lineIndex: lineIndex + 1,
        indent: getLineIndent(line),
        text: line.slice(offset)
    });
}

/** Move the text after the cursor into the block, or else add an item or an empty line to it. */
function splitAboveChildBlock(context: EnterContext, { indent, markerType, lineIndex }: ChildBlock): void {
    const { chunk, node, settings, lines, offset } = context;
    const line = lines[node.lineIndex];
    const textAfter = line.slice(offset).trim() && line.slice(offset);
    if (textAfter || !markerType) {
        insertLine(context, line.slice(0, offset), {
            lineIndex: node.lineIndex + 1,
            indent,
            text: textAfter
        });
        return;
    }

    const depth = node.depth + 1;
    const newMarkerType = resolveMarkerTypeAtDepth(
        chunk, node.lineIndex + 1, depth, node.markerType, markerType, settings);
    insertLine(context, line.slice(0, offset), {
        lineIndex,
        indent,
        text: formatMarker(newMarkerType, 1, getNewTaskState(newMarkerType)),
        siblings: { depth, parentLineIndex: node.lineIndex, markerType: newMarkerType }
    });
}

function addSibling(context: EnterContext): void {
    const { node, settings, lines, lineIndex } = context;
    const { markerType, indent, spaces } = node;
    const ordinal = (node.ordinal ?? 0) + (settings.autoRenumberLists ? 1 : 0);
    const keepsSpaces = markerType.kind !== 'ordered' && markerType.taskState === null && spaces;
    insertLine(context, lines[lineIndex], {
        lineIndex: lineIndex + 1,
        indent,
        text: keepsSpaces
            ? `${markerType.marker}${spaces}`
            : formatMarker(markerType, ordinal, getNewTaskState(markerType)),
        siblings: node
    });
}

function insertLine(
    { view, settings, lines, lineIndex }: EnterContext,
    currentLine: string,
    { indent, text, siblings, ...newLine }: NewLine
): void {
    const nextLines = [...lines];
    nextLines[lineIndex] = currentLine;
    nextLines.splice(newLine.lineIndex, 0, `${indent}${text}`);
    if (siblings && settings.autoRenumberLists) {
        renumberSiblings(nextLines, [{ ...siblings, aroundLineIndex: newLine.lineIndex }], settings);
    }

    const cursorOffset = siblings
        ? getNewItemCursorOffset(nextLines[newLine.lineIndex], siblings.markerType)
        : indent.length;
    dispatchListEdit(
        view,
        nextLines,
        EditorSelection.cursor(getPosition(nextLines, newLine.lineIndex, cursorOffset)),
        newLine.lineIndex
    );
}

/** Go back to the list of the parent, or end the list. */
function leaveEmptyItem({ view, settings, lines, lineIndex, chunk, node }: EnterContext): void {
    if (node.parentLineIndex !== null) {
        moveItems(view, lines, [{ chunk, node }], 'outdent', settings);
        return;
    }

    const nextLines = [...lines];
    nextLines[lineIndex] = node.indent;
    dispatchListEdit(
        view, nextLines, EditorSelection.cursor(getPosition(nextLines, lineIndex, node.indent.length)));
}
