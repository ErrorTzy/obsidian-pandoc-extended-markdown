import { showLabelItems } from '../../features/custom-labels/labelItems';
import { BlockDomProcessor, ReadingModeContext } from '../types';

export class CustomLabelListProcessor implements BlockDomProcessor {
    name = 'custom-label-lists';
    phase = 'block' as const;
    // Any label which is left is a reference for the inline processors.
    priority = 130;

    isEnabled(context: ReadingModeContext): boolean {
        return Boolean(context.config.enableCustomLabelLists);
    }

    process({ element, labels }: ReadingModeContext): void {
        showLabelItems(element, labels);
    }
}
