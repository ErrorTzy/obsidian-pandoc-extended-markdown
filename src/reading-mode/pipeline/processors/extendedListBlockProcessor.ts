import { showRenderedLists } from '../../features/extended-lists/renderedLists';
import { BlockDomProcessor, ReadingModeContext } from '../types';

/** Shows lists which Obsidian does not know. Those of a known source are rendered from it instead. */
export class ExtendedListBlockProcessor implements BlockDomProcessor {
    name = 'extended-list-blocks';
    phase = 'block' as const;
    priority = 120;

    isEnabled({ sectionInfo, shownSource }: ReadingModeContext): boolean {
        return !sectionInfo && shownSource === undefined;
    }

    process(context: ReadingModeContext): void {
        showRenderedLists(context);
    }
}
