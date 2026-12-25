import type { LineDecorator } from '../types';

import { decorateContinuationLine } from './continuationLines';
import { decorateCustomLabel } from './customLabels';
import { decorateDefinition } from './definitions';
import { decorateFencedDiv } from './fencedDivs';
import { decorateOrderedItem } from './orderedLists';
import { decorateLiteralMarker, decorateUnorderedItem } from './unorderedLists';

/** What a line is. Several of them can decorate the same line, whatever their order. */
export const LINE_DECORATORS: readonly LineDecorator[] = [
    decorateFencedDiv,
    decorateDefinition,
    decorateOrderedItem,
    decorateUnorderedItem,
    decorateCustomLabel,
    decorateContinuationLine,
    decorateLiteralMarker
];
