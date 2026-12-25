import type { InlineSyntax } from '../../pipeline/inline/inlineReplacement';

import { matchCustomLabelReferences } from '../../../shared/lists/customLabels';
import { createLabelReference } from './labelElements';

/** References to custom labels, as in `{::P}`. */
export const labelReferences: InlineSyntax = {
    isEnabled: ({ config }) => config.enableCustomLabelLists,
    findMatches: ({ text }, { labels }) => matchCustomLabelReferences(text).flatMap(match => {
        const [source, rawLabel] = match;
        const start = match.index ?? 0;
        const label = labels.getLabel(rawLabel);
        return label === null ? [] : [{
            start,
            end: start + source.length,
            createNode: () => createLabelReference(rawLabel, label)
        }];
    })
};
