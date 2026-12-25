import type { InlineSyntax } from '../../pipeline/inline/inlineReplacement';

import { CSS_CLASSES } from '../../../core/constants';
import { findSmartDashMatches } from '../../../shared/inline/smartDash';

/** Dashes written as `--` and `---`. */
export const smartDashes: InlineSyntax = {
    isEnabled: ({ config }) => config.enableSmartDashes,
    findMatches: ({ text }) => findSmartDashMatches(text, false).map(({ start, end, renderedText }) => ({
        start,
        end,
        createNode: () => {
            const span = document.createElement('span');
            span.className = CSS_CLASSES.SMART_DASH;
            span.textContent = renderedText;
            return span;
        }
    }))
};
