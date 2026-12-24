import { processListMarkers } from '../../features/unordered-lists/markerPreviews';
import { BlockDomProcessor, ReadingModeContext } from '../types';

export class UnorderedListMarkerProcessor implements BlockDomProcessor {
    name = 'unordered-list-marker-classes';
    phase = 'block' as const;
    priority = 20;

    process(context: ReadingModeContext): void {
        processListMarkers(context);
    }
}
