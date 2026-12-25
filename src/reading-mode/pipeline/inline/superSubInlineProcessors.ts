import { CSS_CLASSES } from '../../../core/constants';
import { ListPatterns } from '../../../shared/patterns';
import { findRenderedStyledSpans } from '../../../shared/textStyles/inlineSpans';
import { findScriptMatches } from '../../../shared/textStyles/scriptMatches';
import { getEnabledTextStyles } from '../../../shared/textStyles/textStyles';
import { InlineTextMatch, InlineTextPiece, InlineTextProcessor, ReadingModeContext } from '../types';

abstract class BaseSuperSubInlineProcessor implements InlineTextProcessor {
    phase = 'inline' as const;
    abstract name: string;
    abstract priority: number;
    abstract type: 'superscript' | 'subscript';
    abstract tagName: 'sup' | 'sub';
    abstract className: string;
    abstract isEnabled(context: ReadingModeContext): boolean;

    findMatches(text: string, _piece: InlineTextPiece, { config }: ReadingModeContext): InlineTextMatch[] {
        const pattern = this.type === 'superscript'
            ? ListPatterns.SUPERSCRIPT
            : ListPatterns.SUBSCRIPT;
        const spans = findRenderedStyledSpans(text, getEnabledTextStyles(config));

        return findScriptMatches(text, pattern, spans).map(({ from, to, content }) => ({
            start: from,
            end: to,
            type: this.type,
            // Styled text in the script is still written as its source.
            data: { content: ListPatterns.unescapeSpaces(content) }
        }));
    }

    createReplacement(match: InlineTextMatch): Node {
        const element = document.createElement(this.tagName);
        element.className = this.className;
        element.textContent = getStringData(match, 'content');
        return element;
    }

    process(): void {
        return;
    }
}

export class SuperscriptInlineProcessor extends BaseSuperSubInlineProcessor {
    name = 'superscript';
    priority = 320;
    type = 'superscript' as const;
    tagName = 'sup' as const;
    className = CSS_CLASSES.SUPERSCRIPT;

    isEnabled(context: ReadingModeContext): boolean {
        return Boolean(context.config.enableSuperSubscripts) &&
            context.config.enableSuperscript !== false;
    }
}

export class SubscriptInlineProcessor extends BaseSuperSubInlineProcessor {
    name = 'subscript';
    priority = 330;
    type = 'subscript' as const;
    tagName = 'sub' as const;
    className = CSS_CLASSES.SUBSCRIPT;

    isEnabled(context: ReadingModeContext): boolean {
        return Boolean(context.config.enableSuperSubscripts) &&
            context.config.enableSubscript !== false;
    }
}

function getStringData(match: InlineTextMatch, key: string): string {
    const value = match.data?.[key];
    return typeof value === 'string' ? value : '';
}
