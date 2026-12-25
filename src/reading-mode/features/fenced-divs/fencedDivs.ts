import type { ReadingModeContext } from '../../pipeline/context';

import { isStaticDocument } from '../../pipeline/shownSource';
import { processDivSection } from './divPreviews';
import { showDivsInText, showStaticDivs } from './staticDivs';

/** Show the fenced divs in an element, or in the preview which it is a section of. */
export function showFencedDivs(context: ReadingModeContext): void {
    const { config, element, shownSource } = context;
    // A section which is no longer part of a block goes through the steps long after Obsidian rendered it.
    if (!config.enableFencedDivs || processDivSection(context)) {
        return;
    }
    if (shownSource !== undefined && isStaticDocument(context)) {
        showStaticDivs(element, shownSource, config);
    } else {
        showDivsInText(context);
    }
}
