// External libraries
import { Text } from '@codemirror/state';

// Types
import { CodeRegion } from '../../../shared/types/codeTypes';
import { PandocExtendedMarkdownSettings } from '../../../core/settings';

// Patterns
import { ListPatterns } from '../../../shared/patterns';

// Utils
import { parseTaskCheckboxPrefix } from '../../../shared/utils/listContext';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { validateListBlocks } from '../../validators/listBlockValidator';
import { isLineInCodeRegion } from '../utils/codeDetection';

export interface ExampleScanResult {
    exampleLabels: Map<string, number>;
    exampleContent: Map<string, string>;
    exampleLineNumbers: Map<number, number>;
    duplicateLabels: Map<string, number>;
    duplicateLabelContent: Map<string, string>;
    duplicateLineNumbers: Set<number>;
}

export function createExampleScanResult(): ExampleScanResult {
    return {
        exampleLabels: new Map<string, number>(),
        exampleContent: new Map<string, string>(),
        exampleLineNumbers: new Map<number, number>(),
        duplicateLabels: new Map<string, number>(),
        duplicateLabelContent: new Map<string, string>(),
        duplicateLineNumbers: new Set<number>()
    };
}

export function scanExampleLabelsFromDoc(
    doc: Text,
    settings: PandocExtendedMarkdownSettings,
    codeRegions?: CodeRegion[],
    lines: string[] = doc.toString().split('\n'),
    knownInvalidLines?: ReadonlySet<number>
): ExampleScanResult {
    const result = createExampleScanResult();
    if (!isSyntaxFeatureEnabled(settings, 'enableExampleLists')) {
        return result;
    }

    const counter = { value: 1 };
    const invalidLines = knownInvalidLines ?? validateListBlocks(doc, settings);
    const firstLines = new Map<string, number>();

    for (let i = 0; i < lines.length; i++) {
        if (codeRegions && isLineInCodeRegion(i + 1, doc, codeRegions)) {
            continue;
        }

        if (!invalidLines.has(i + 1)) {
            processExampleLine(lines[i], i + 1, counter, result, firstLines);
        }
    }

    return result;
}

function processExampleLine(
    line: string,
    lineNum: number,
    counter: { value: number },
    result: ExampleScanResult,
    firstLines: Map<string, number>
): void {
    const exampleMatch = ListPatterns.isExampleList(line);

    if (exampleMatch && exampleMatch.length >= 5) {
        const indent = exampleMatch[1] || '';
        const fullMarker = exampleMatch[2] || '';
        const label = exampleMatch[3] || '';
        const space = exampleMatch[4] || '';
        const rawContent = line.substring(
            indent.length + fullMarker.length + space.length
        );
        const content = parseTaskCheckboxPrefix(space, rawContent)?.content ?? rawContent;

        if (label && result.exampleLabels.has(label)) {
            result.duplicateLineNumbers.add(lineNum);
            if (!result.duplicateLabels.has(label)) {
                result.duplicateLabels.set(label, firstLines.get(label) ?? 0);
                result.duplicateLabelContent.set(label, result.exampleContent.get(label) || '');
            }
        } else if (label) {
            result.exampleLabels.set(label, counter.value);
            result.exampleContent.set(label, content);
            firstLines.set(label, lineNum);
        }

        result.exampleLineNumbers.set(lineNum, counter.value);
        counter.value++;
    }
}
