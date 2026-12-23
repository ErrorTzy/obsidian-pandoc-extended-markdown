import type { PandocExtendedMarkdownSettings } from '../../core/settings';

import { isSyntaxFeatureEnabled } from '../../shared/types/settingsTypes';
import { underlineRenderedContent } from '../../shared/underline/underlineMarkup';

/** Only the editor's own tables have this element, not those in Reading mode. */
const NATIVE_CELL = '.table-cell-wrapper';

/** Underline text in a cell which Obsidian rendered for a table in Live Preview. */
export function underlineNativeTableCell(
    element: HTMLElement,
    settings: PandocExtendedMarkdownSettings
): void {
    if (element.matches(NATIVE_CELL) && isSyntaxFeatureEnabled(settings, 'enableUnderline')) {
        underlineRenderedContent(element);
    }
}
