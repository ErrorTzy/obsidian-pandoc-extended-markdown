import type { InlineMatcher } from '../types';

import { CSS_CLASSES } from '../../../core/constants';
import { ListPatterns } from '../../../shared/patterns';
import { isCustomLabelListsEnabled } from '../../../shared/types/settingsTypes';
import { isEscaped } from '../../../shared/utils/smartDash';
import { ReferenceWidget } from '../../widgets/ReferenceWidget';
import { replaceText } from './replaceText';

/** Finds the references to items with custom labels, as in `see {::P(#a)}`. */
export const findCustomLabelReferences: InlineMatcher = (text, offset, { preview, scan: { labels }, settings }) =>
    isCustomLabelListsEnabled(settings)
        ? ListPatterns.findCustomLabelReferences(text).flatMap(match => {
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
