import type { InlineProcessor } from '../types';

import { CustomLabelReferenceProcessor } from './CustomLabelReferenceProcessor';
import { ExampleReferenceProcessor } from './ExampleReferenceProcessor';
import { FencedDivReferenceProcessor } from './FencedDivReferenceProcessor';
import { SmartDashProcessor } from './SmartDashProcessor';
import { SubscriptProcessor } from './SubscriptProcessor';
import { SuperscriptProcessor } from './SuperscriptProcessor';

/** Create the processors of inline syntax. The first one wins if several find a match at a position. */
export function createInlineProcessors(): InlineProcessor[] {
    return [
        new ExampleReferenceProcessor(),
        new FencedDivReferenceProcessor(),
        new SuperscriptProcessor(),
        new SubscriptProcessor(),
        new SmartDashProcessor(),
        new CustomLabelReferenceProcessor()
    ];
}
