import { EditorView, KeyBinding } from '@codemirror/view';
import { EditorSelection } from '@codemirror/state';
import { isExtendedList } from '../utils/markerDetection';
import { getLineIndent } from '../utils/standardListStructure';
import { resolveSettings, SettingsProvider } from '../types';

/**
 * Creates the Shift+Enter key handler for list continuation.
 *
 * @returns KeyBinding for Shift+Enter key
 */
export function createShiftEnterHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Shift-Enter',
        run: (view: EditorView): boolean => {
            const settings = resolveSettings(settingsProvider);
            const state = view.state;
            const selection = state.selection.main;

            // Get the current line
            const line = state.doc.lineAt(selection.from);
            const lineText = line.text;

            // Check if we're in any kind of extended list
            if (isExtendedList(lineText, settings)) {
                // Below the text of the item, or deeper, so that the line belongs to it.
                const continuationIndent = `${getLineIndent(lineText)}   `;
                const insertPos = selection.from;

                const changes = {
                    from: insertPos,
                    to: insertPos,
                    insert: '\n' + continuationIndent
                };

                const transaction = state.update({
                    changes,
                    selection: EditorSelection.cursor(insertPos + 1 + continuationIndent.length)
                });

                view.dispatch(transaction);
                return true;
            }

            return false; // Let default Shift+Enter handling take over for non-extended lists
        }
    };
}
