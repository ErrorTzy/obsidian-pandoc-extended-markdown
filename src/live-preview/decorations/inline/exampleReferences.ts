import type { InlineMatcher } from '../types';

import { CSS_CLASSES } from '../../../core/constants';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { findExampleReferences as findReferences, formatExampleNumber } from '../../../shared/inline/citations';
import { ReferenceWidget } from '../../widgets/ReferenceWidget';
import { replaceText } from './replaceText';

/** Finds the references to examples, as in `see (@good)` and `see @good`. */
export const findExampleReferences: InlineMatcher = (text, offset, { preview, scan, settings }) =>
    isSyntaxFeatureEnabled(settings, 'enableExampleLists')
        ? findReferences(text, key => scan.fencedDivs.labels.has(key)).flatMap(reference => {
            const example = scan.examples.getLabeled(reference.label);
            return example === null ? [] : {
                from: offset + reference.start,
                to: offset + reference.end,
                decoration: replaceText(new ReferenceWidget(
                    formatExampleNumber(example.number, reference.hasParentheses),
                    example.content,
                    { className: CSS_CLASSES.EXAMPLE_REF },
                    preview
                ))
            };
        })
        : [];
