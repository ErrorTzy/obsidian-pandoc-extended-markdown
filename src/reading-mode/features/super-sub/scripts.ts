import type { ScriptTag } from '../../../shared/textStyles/scriptMatches';
import type { InlineSyntax } from '../../pipeline/inline/inlineReplacement';

import { CSS_CLASSES } from '../../../core/constants';
import { findRenderedStyledSpans } from '../../../shared/textStyles/inlineSpans';
import { findScriptMatches } from '../../../shared/textStyles/scriptMatches';
import { getEnabledTextStyles } from '../../../shared/textStyles/textStyles';

const ESCAPED_SPACE = /\\ /g;

/** Superscripts, as in `x^2^`. */
export const superscripts: InlineSyntax = {
    isEnabled: ({ config }) => config.enableSuperscript,
    findMatches: createFinder('sup', CSS_CLASSES.SUPERSCRIPT)
};

/** Subscripts, as in `H~2~O`. */
export const subscripts: InlineSyntax = {
    isEnabled: ({ config }) => config.enableSubscript,
    findMatches: createFinder('sub', CSS_CLASSES.SUBSCRIPT)
};

function createFinder(tag: ScriptTag, className: string): InlineSyntax['findMatches'] {
    return ({ text }, { config }) => {
        const spans = findRenderedStyledSpans(text, getEnabledTextStyles(config));
        return findScriptMatches(tag, text, spans, false).map(({ from, to, content }) => ({
            start: from,
            end: to,
            createNode: () => {
                const element = document.createElement(tag);
                element.className = className;
                // Styled text in the script is still written as its source.
                element.textContent = content.replace(ESCAPED_SPACE, ' ');
                return element;
            }
        }));
    };
}
