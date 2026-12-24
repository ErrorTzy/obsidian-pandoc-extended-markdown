import type { TableSettings } from '../utils/tableOptions';

import { withErrorBoundary } from '../utils/errorHandler';
import { DocumentExamples } from '../utils/exampleNumbers';
import { createTableOptions } from '../utils/tableOptions';

export interface ExampleListItem {
    renderedNumber: number;
    rawLabel: string;  // e.g., "@a", "@", "@b"
    content: string;
    lineNumber: number;
    position: { line: number; ch: number };
}

export function extractExampleLists(content: string, settings: TableSettings): ExampleListItem[] {
    return withErrorBoundary(
        () => DocumentExamples.read(content, createTableOptions(settings)).all.map(example => ({
            renderedNumber: example.number,
            rawLabel: `@${example.label}`,
            content: example.content,
            lineNumber: example.line,
            position: { line: example.line, ch: 0 }
        })),
        [],
        'ExampleListExtractor.extractExampleLists'
    );
}
