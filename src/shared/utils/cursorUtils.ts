import { ProcessingContext, ContentRegion } from '../../live-preview/pipeline/types';

/** Get the position of the cursor in a region, which can also be before or after it. */
export function getRegionCursorPosition(context: ProcessingContext, region: ContentRegion): number {
    const cursorPos = context.view?.state?.selection?.main?.head;
    return cursorPos !== undefined ? cursorPos - region.from : -1;
}
