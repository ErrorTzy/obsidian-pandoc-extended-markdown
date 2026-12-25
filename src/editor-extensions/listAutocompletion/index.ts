import type { KeyBinding } from '@codemirror/view';

import { createEnterHandler } from './handlers/enterHandler';
import { createShiftEnterHandler } from './handlers/shiftEnterHandler';
import { createShiftTabHandler, createTabHandler } from './handlers/tabHandler';
import type { SettingsProvider } from './types';

/** Create the key bindings which edit lists. They return false for keys which are not theirs. */
export function createListAutocompletionKeymap(settings: SettingsProvider): KeyBinding[] {
    return [
        createEnterHandler(settings),
        createShiftEnterHandler(settings),
        createTabHandler(settings),
        createShiftTabHandler(settings)
    ];
}
