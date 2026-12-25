import type { InlineMatcher } from '../types';

import { findCustomLabelReferences } from './customLabelReferences';
import { findExampleReferences } from './exampleReferences';
import { findFencedDivReferences } from './fencedDivReferences';
import { findSubscripts, findSuperscripts } from './scripts';
import { findSmartDashes } from './smartDashes';

/** The syntax in the text of lines. The first one wins if several start at a position. */
export const INLINE_MATCHERS: readonly InlineMatcher[] = [
    findExampleReferences,
    findFencedDivReferences,
    findSuperscripts,
    findSubscripts,
    findSmartDashes,
    findCustomLabelReferences
];
