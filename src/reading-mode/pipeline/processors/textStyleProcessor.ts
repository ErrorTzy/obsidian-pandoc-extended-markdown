import { processTextStyles } from '../../features/text-styles/textStyles';
import { getEnabledTextStyles } from '../../../shared/textStyles/textStyles';
import { ReadingModeContext, ReadingModeProcessor } from '../types';

/**
 * Shows spans like `[text]{.smallcaps}`. Other processors match their syntax in
 * single text nodes, so the brackets stay in the text until they are done.
 */
export class TextStyleProcessor implements ReadingModeProcessor {
    name = 'text-styles';
    phase = 'inline' as const;
    priority = 450;

    isEnabled({ config }: ReadingModeContext): boolean {
        return getEnabledTextStyles(config).length > 0;
    }

    process(context: ReadingModeContext): void {
        processTextStyles(context);
    }
}
