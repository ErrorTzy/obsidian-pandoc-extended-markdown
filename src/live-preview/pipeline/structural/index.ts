import type { StructuralProcessor } from '../types';

import { CustomLabelProcessor } from './CustomLabelProcessor';
import { DefinitionProcessor } from './DefinitionProcessor';
import { ExampleListProcessor } from './ExampleListProcessor';
import { FancyListProcessor } from './FancyListProcessor';
import { FencedDivProcessor } from './FencedDivProcessor';
import { HashListProcessor } from './HashListProcessor';
import { ListContinuationProcessor } from './ListContinuationProcessor';
import { StandardListProcessor } from './StandardListProcessor';

/** Create the processors in the order in which they see a line, until one of them skips the rest. */
export function createStructuralProcessors(): StructuralProcessor[] {
    return [
        // Containers only style the lines of the blocks in them.
        new FencedDivProcessor(),
        new DefinitionProcessor(),
        new HashListProcessor(),
        new CustomLabelProcessor(),
        new FancyListProcessor(),
        new StandardListProcessor(),
        new ExampleListProcessor(),
        // It indents lines which no list item starts on.
        new ListContinuationProcessor()
    ];
}
