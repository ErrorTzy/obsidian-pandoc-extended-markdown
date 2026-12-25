import { Decoration } from '@codemirror/view';
import { InlineProcessor, InlineMatch, ProcessingContext, ContentRegion } from '../types';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { findExampleReferences } from '../../../shared/utils/citations';
import { ExampleReferenceWidget } from '../../widgets';
import { getRegionCursorPosition } from '../../../shared/utils/cursorUtils';
import { buildReferenceContext } from '../../../shared/utils/contextUtils';

/**
 * Processes references to examples, such as `(@label)` and `@label`, in content
 */
export class ExampleReferenceProcessor implements InlineProcessor {
    name = 'example-reference';
    priority = 10;
    supportedRegions = new Set(['list-content', 'definition-content', 'paragraph', 'normal']);
    
    findMatches(text: string, region: ContentRegion, context: ProcessingContext): InlineMatch[] {
        const matches: InlineMatch[] = [];

        if (!isSyntaxFeatureEnabled(context.settings, 'enableExampleLists')) {
            return matches;
        }

        // Get cursor position relative to region
        const regionCursorPos = getRegionCursorPosition(context, region);
        
        const isKnown = (key: string): boolean => context.fencedDivLabels?.has(key) ?? false;
        for (const { label, start, end, hasParentheses } of findExampleReferences(text, isKnown)) {
            const cursorInRef = regionCursorPos >= start && regionCursorPos <= end;
            
            // Only create match if label exists and cursor is not within it
            if (context.exampleLabels.has(label) && !cursorInRef) {
                matches.push({
                    from: start,
                    to: end,
                    type: 'example-ref',
                    data: { 
                        label,
                        hasParentheses,
                        region
                    }
                });
            }
        }
        
        return matches;
    }
    
    createDecoration(match: InlineMatch, context: ProcessingContext): Decoration {
        const label = typeof match.data.label === 'string' ? match.data.label : '';
        const region = match.data.region as ContentRegion | undefined;
        const number = context.exampleLabels.get(label) || 0;
        const content = context.exampleContent.get(label) || '';
        const absolutePosition = match.from + (region?.from || 0);
        
        // Create a context object to pass to the widget for processing references in popovers
        const referenceContext = buildReferenceContext(context);
        
        return Decoration.replace({
            widget: new ExampleReferenceWidget(
                number, 
                content, 
                context.view, 
                absolutePosition,
                context.app,
                context.component,
                referenceContext,
                match.data.hasParentheses !== false
            ),
            inclusive: false
        });
    }
}
