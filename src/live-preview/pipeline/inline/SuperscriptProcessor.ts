import { Decoration } from '@codemirror/view';
import { InlineProcessor, InlineMatch, ProcessingContext, ContentRegion } from '../types';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { getEnabledTextStyles } from '../../../shared/textStyles/textStyles';
import { ListPatterns } from '../../../shared/patterns';
import { SuperscriptWidget } from '../../widgets';
import { getRegionCursorPosition } from '../../../shared/utils/cursorUtils';
import { findStyledSpans } from '../../../shared/textStyles/inlineSpans';
import { findScriptMatches } from '../../../shared/textStyles/scriptMatches';

/**
 * Processes superscript syntax (^text^) in content
 */
export class SuperscriptProcessor implements InlineProcessor {
    name = 'superscript';
    priority = 20;
    supportedRegions = new Set(['list-content', 'definition-content', 'paragraph', 'normal']);
    
    findMatches(text: string, region: ContentRegion, context: ProcessingContext): InlineMatch[] {
        const matches: InlineMatch[] = [];

        if (!isSyntaxFeatureEnabled(context.settings, 'enableSuperscript')) {
            return matches;
        }
        
        // Pattern for superscript: ^text^ but not ~text~
        // Uses negative character classes for compatibility with older browsers
        const pattern = ListPatterns.SUPERSCRIPT_INLINE;
        
        // Get cursor position relative to region
        const regionCursorPos = getRegionCursorPosition(context, region);
        
        const styles = getEnabledTextStyles(context.settings);
        for (const match of findScriptMatches(text, pattern, findStyledSpans(text, styles))) {
            const { from: supStart, to: supEnd } = match;
            const cursorInSup = regionCursorPos >= supStart && regionCursorPos <= supEnd;
            
            // Only create match if cursor is not within it
            if (!cursorInSup) {
                matches.push({
                    from: supStart,
                    to: supEnd,
                    type: 'superscript',
                    data: {
                        content: match.content,
                        rawText: match.rawText,
                        absoluteFrom: region.from + supStart
                    }
                });
            }
        }
        
        return matches;
    }
    
    createDecoration(match: InlineMatch, context: ProcessingContext): Decoration {
        const { content, absoluteFrom } = match.data;
        
        return Decoration.replace({
            widget: new SuperscriptWidget(
                content, context.view, absoluteFrom, getEnabledTextStyles(context.settings)),
            inclusive: false
        });
    }
}
