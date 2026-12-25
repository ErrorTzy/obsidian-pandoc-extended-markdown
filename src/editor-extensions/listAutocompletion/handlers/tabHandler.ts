import type { EditorView, KeyBinding } from '@codemirror/view';

import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';
import { resolveSettings, SettingsProvider } from '../types';
import { findOwner, ListOwner } from '../utils/listChunk';
import { findVerbatimLines } from '../utils/verbatimLines';
import { MoveDirection, moveItems } from './moveItems';

export function createTabHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Tab',
        run: view => moveSelectedItems(view, 'indent', resolveSettings(settingsProvider))
    };
}

export function createShiftTabHandler(settingsProvider: SettingsProvider): KeyBinding {
    return {
        key: 'Shift-Tab',
        run: view => moveSelectedItems(view, 'outdent', resolveSettings(settingsProvider))
    };
}

function moveSelectedItems(
    view: EditorView,
    direction: MoveDirection,
    settings: PandocExtendedMarkdownSettings
): boolean {
    const { doc, selection } = view.state;
    const { from, to } = selection.main;
    const lines = doc.toString().split('\n');
    const verbatimLines = findVerbatimLines(lines, settings);
    const owners = new Map<number, ListOwner>();
    // A selection which ends at the start of a line does not include this line.
    const lastLineNumber = doc.lineAt(Math.max(from, to - 1)).number;
    let owner: ListOwner | null = null;

    for (let lineNumber = doc.lineAt(from).number; lineNumber <= lastLineNumber; lineNumber++) {
        owner = findOwner(lines, lineNumber - 1, settings, verbatimLines, owner?.chunk);
        if (owner && !verbatimLines.has(lineNumber - 1)) {
            owners.set(owner.node.lineIndex, owner);
        }
    }
    if (owners.size === 0) {
        return false;
    }

    moveItems(view, lines, [...owners.values()], direction, settings);
    return true;
}
