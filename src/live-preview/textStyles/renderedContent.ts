import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';

import { styleRenderedContent } from '../../shared/textStyles/renderedTextStyles';
import { getEnabledTextStyles } from '../../shared/textStyles/textStyles';
import { CELL_EDITOR } from '../tables/cellEditorHost';

/** Cells of Obsidian's own tables, and callouts. Reading mode has neither element. */
const EDITOR_CONTENT = `${CELL_EDITOR}, .cm-callout *`;

/** Style text in content which Obsidian rendered as a part of Live Preview. */
export function styleEditorContent(
    element: HTMLElement,
    settings: PandocExtendedMarkdownSettings
): void {
    if (element.matches(EDITOR_CONTENT)) {
        styleRenderedContent(element, getEnabledTextStyles(settings));
    }
}
