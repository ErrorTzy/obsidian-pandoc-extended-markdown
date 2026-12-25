import type { InlineMatcher } from '../types';

import { CSS_CLASSES } from '../../../core/constants';
import { matchCustomLabelReferences } from '../../../shared/lists/customLabels';
import { isCustomLabelListsEnabled } from '../../../shared/types/settingsTypes';
import { isEscaped } from '../../../shared/inline/escapes';
import { ReferenceWidget } from '../../widgets/ReferenceWidget';
import { replaceText } from './replaceText';

/** Finds the references to items with custom labels, as in `see {::P(#a)}`. */
export const findCustomLabelReferences: InlineMatcher = (text, offset, { preview, scan: { labels }, settings }) =>
    isCustomLabelListsEnabled(settings)
        ? matchCustomLabelReferences(text).flatMap(match => {
            const [source, rawLabel] = match;
            const start = match.index ?? 0;
            const label = isEscaped(text, start) ? null : labels.getLabel(rawLabel);
            if (label === null) {
                return [];
            }
            const content = labels.getLabeled(label)?.content ?? '';
            const appearance = { className: CSS_CLASSES.EXAMPLE_REF, dataset: { customLabelRef: label } };
            return {
                from: offset + start,
                to: offset + start + source.length,
                decoration: replaceText(new ReferenceWidget(`(${label})`, content, appearance, preview))
            };
        })
        : [];
