import { InlineTextProcessor } from '../types';

import { CustomLabelReferenceInlineProcessor } from './customLabelReferenceInlineProcessor';
import { ExampleReferenceInlineProcessor } from './exampleReferenceInlineProcessor';
import { FencedDivReferenceInlineProcessor } from './fencedDivReferenceInlineProcessor';
import { SmartDashInlineProcessor } from './smartDashInlineProcessor';
import {
    SubscriptInlineProcessor,
    SuperscriptInlineProcessor
} from './superSubInlineProcessors';

/** Processors for inline syntax, in the order in which they claim text. */
export function createInlineProcessors(): InlineTextProcessor[] {
    return [
        new ExampleReferenceInlineProcessor(),
        new FencedDivReferenceInlineProcessor(),
        new SuperscriptInlineProcessor(),
        new SubscriptInlineProcessor(),
        new SmartDashInlineProcessor(),
        new CustomLabelReferenceInlineProcessor()
    ];
}
