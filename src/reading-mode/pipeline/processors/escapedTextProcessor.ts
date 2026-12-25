import { processEscapedText } from '../../features/text-styles/escapedText';
import { ReadingModeContext, ReadingModeProcessor } from '../types';

/** Marks characters after a backslash as text, before any other processor looks for syntax. */
export class EscapedTextProcessor implements ReadingModeProcessor {
    name = 'escaped-text';
    phase = 'setup' as const;
    priority = 10;

    process(context: ReadingModeContext): void {
        processEscapedText(context);
    }
}
