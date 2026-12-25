import { EditorSelection } from '@codemirror/state';
import type { KeyBinding } from '@codemirror/view';

import { resolveSettings, SettingsProvider } from '../types';
import { getContentOffset, parseListItem } from '../utils/listItem';
import { findVerbatimLines } from '../utils/verbatimLines';

/** Create the key binding of Shift+Enter, which adds a line of text to an item. */
export function createShiftEnterHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Shift-Enter',
        run: view => {
            const { doc, selection } = view.state;
            const { empty, head } = selection.main;
            const line = doc.lineAt(head);
            const settings = resolveSettings(settingsProvider);
            const item = parseListItem(line.text, settings);
            if (!empty || !item || item.kind === 'unordered' || head < line.from + getContentOffset(item) ||
                findVerbatimLines(doc.toString().split('\n'), settings).has(line.number - 1)) {
                return false;
            }

            // Three spaces are enough for the line to belong to the item.
            const insert = `\n${item.indent}   `;
            view.dispatch({
                changes: { from: head, insert },
                selection: EditorSelection.cursor(head + insert.length)
            });
            return true;
        }
    };
}
