import {
    Annotation,
    EditorSelection,
    EditorState,
    type ChangeSpec,
    type Extension,
    type SelectionRange
} from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** The lines of the document after an edit of a list. */
const expectedLines = Annotation.define<readonly string[]>();

/**
 * Change the lines of the document in one transaction, which only touches those that differ.
 *
 * @param insertedLineIndex - The line of `nextLines` which is new, if there is one
 */
export function dispatchListEdit(
    view: EditorView,
    nextLines: readonly string[],
    selection: SelectionRange,
    insertedLineIndex = Infinity
): void {
    const changes: ChangeSpec[] = [];
    view.state.doc.toString().split('\n').forEach((text, index) => {
        const nextIndex = index < insertedLineIndex ? index : index + 1;
        const isAboveInsertedLine = nextIndex === insertedLineIndex - 1;
        if (text === nextLines[nextIndex] && !isAboveInsertedLine) {
            return;
        }
        const line = view.state.doc.line(index + 1);
        if (text !== nextLines[nextIndex]) {
            changes.push({ from: line.from, to: line.to, insert: nextLines[nextIndex] });
        }
        if (isAboveInsertedLine) {
            changes.push({ from: line.to, insert: `\n${nextLines[insertedLineIndex]}` });
        }
    });

    view.dispatch({
        changes,
        selection: EditorSelection.create([selection]),
        annotations: expectedLines.of(nextLines)
    });
}

/** Get the position of a character in the document which some lines make up. */
export function getPosition(
    lines: readonly string[],
    lineIndex: number,
    offset: number
): number {
    let position = Math.min(offset, lines[lineIndex].length);
    for (let index = 0; index < lineIndex; index++) {
        position += lines[index].length + 1;
    }
    return position;
}

/**
 * Restore the lines of list edits which Obsidian renumbered, as it only knows `1.` and `1)`.
 * It has to be registered with the highest precedence, so that it runs after Obsidian's filter.
 */
export function createListEditFilter(): Extension {
    return EditorState.transactionFilter.of(transaction => {
        const lines = transaction.annotation(expectedLines);
        if (transaction.newDoc.lines !== lines?.length) {
            return transaction;
        }

        const changes: ChangeSpec[] = [];
        transaction.newDoc.toString().split('\n').forEach((text, index) => {
            if (text !== lines[index]) {
                const line = transaction.newDoc.line(index + 1);
                changes.push({ from: line.from, to: line.to, insert: lines[index] });
            }
        });
        return changes.length > 0 ? [transaction, { changes, sequential: true }] : transaction;
    });
}
