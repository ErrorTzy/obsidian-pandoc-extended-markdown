import { processDivSection } from '../../features/fenced-divs/divPreviews';
import { showDivsInText, showStaticDivs } from '../../features/fenced-divs/staticDivs';
import { isStaticDocument } from '../shownSource';
import { BlockDomProcessor, ReadingModeContext } from '../types';

export class FencedDivBlockProcessor implements BlockDomProcessor {
    name = 'fenced-div-blocks';
    phase = 'block' as const;
    priority = 60;

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableFencedDivs;
    }

    process(context: ReadingModeContext): void {
        const { config, element, shownSource } = context;
        if (processDivSection(context)) {
            return;
        }
        if (shownSource !== undefined && isStaticDocument(context)) {
            showStaticDivs(element, shownSource, config);
        } else {
            showDivsInText(context);
        }
    }
}
