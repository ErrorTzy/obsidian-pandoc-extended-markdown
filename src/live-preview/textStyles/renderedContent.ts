import type { PandocExtendedMarkdownSettings } from '../../core/settings';

import { styleRenderedContent } from '../../shared/textStyles/renderedTextStyles';
import { getEnabledTextStyles } from '../../shared/textStyles/textStyles';

/** Cells of Obsidian's own tables, and callouts. Reading mode has neither element. */
const EDITOR_CONTENT = '.table-cell-wrapper, .cm-callout *';

/** Style text in content which Obsidian rendered as a part of Live Preview. */
export function styleEditorContent(
    element: HTMLElement,
    settings: PandocExtendedMarkdownSettings
): void {
    if (element.matches(EDITOR_CONTENT)) {
        styleRenderedContent(element, getEnabledTextStyles(settings));
    }
}
