import type { DocumentExamples } from '../../../shared/utils/exampleNumbers';

/** The examples of a document, for the decorations of its lines. Line numbers are one-based. */
export interface ExampleScanResult {
    exampleLabels: Map<string, number>;
    exampleContent: Map<string, string>;
    exampleLineNumbers: Map<number, number>;
    /** The line where a repeated label occurs first. */
    duplicateLabels: Map<string, number>;
    duplicateLabelContent: Map<string, string>;
    duplicateLineNumbers: Set<number>;
}

export function createExampleScanResult(examples?: DocumentExamples): ExampleScanResult {
    const result: ExampleScanResult = {
        exampleLabels: new Map<string, number>(),
        exampleContent: new Map<string, string>(),
        exampleLineNumbers: new Map<number, number>(),
        duplicateLabels: new Map<string, number>(),
        duplicateLabelContent: new Map<string, string>(),
        duplicateLineNumbers: new Set<number>()
    };
    examples?.all.forEach(({ line, cell, label, content, number, isDuplicate }) => {
        if (cell === undefined) {
            result.exampleLineNumbers.set(line + 1, number);
        }
        if (isDuplicate) {
            const first = examples.getLabeled(label);
            result.duplicateLineNumbers.add(line + 1);
            result.duplicateLabels.set(label, (first?.line ?? 0) + 1);
            result.duplicateLabelContent.set(label, first?.content ?? '');
        } else if (label) {
            result.exampleLabels.set(label, number);
            result.exampleContent.set(label, content);
        }
    });
    return result;
}
