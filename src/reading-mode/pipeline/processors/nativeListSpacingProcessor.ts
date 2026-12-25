import { processNativeLists } from '../../features/native-lists/nativeListPreviews';
import { BlockDomProcessor, ReadingModeContext } from '../types';

export class NativeListSpacingProcessor implements BlockDomProcessor {
    name = 'native-list-spacing';
    phase = 'block' as const;
    priority = 70;

    process(context: ReadingModeContext): void {
        processNativeLists(context);
    }
}
