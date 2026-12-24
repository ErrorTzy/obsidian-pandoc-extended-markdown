import { FencedDivAttributes } from '../../../shared/types/fencedDivTypes';
import { ProcessorConfig } from '../../../shared/types/processorConfig';
import {
    allowsFencedDivOpeningAfterLine,
    isFencedDivClosing,
    parseFencedDivOpening
} from '../../../live-preview/pipeline/structural/fencedDiv/parser';

import { getDocumentLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';
import { CapturedListClosingSignatures, SourceOpeningState, SourceOpeningEligibility } from './types';

export function getAllowedFencedDivOpening(
    lineText: string,
    config: ProcessorConfig,
    canOpenAtCurrentLine: boolean,
    sourceOpeningState?: SourceOpeningState,
    consumeSourceOpening: boolean = true,
    allowNonStrictNestedOpening: boolean = false
): FencedDivAttributes | null {
    const opening = (sourceOpeningState || canOpenAtCurrentLine)
        ? parseFencedDivOpening(lineText, config)
        : null;
    if (!opening) {
        return null;
    }

    if (!sourceOpeningState) {
        return opening;
    }

    return isOpeningAllowedBySource(
        lineText,
        sourceOpeningState,
        consumeSourceOpening,
        allowNonStrictNestedOpening && config.enableReadableFencedDivSyntax !== false
    )
        ? opening
        : null;
}

export function createSourceOpeningState(
    sourceText: string,
    config: ProcessorConfig,
    capturedListClosingSignatures?: CapturedListClosingSignatures
): SourceOpeningState {
    return {
        openings: findSourceOpenings(sourceText, config),
        index: 0,
        sourceLines: getDocumentLines(sourceText),
        lineIndex: 0,
        inObsidianComment: false,
        capturedListClosingSignatures
    };
}

const findSourceOpenings = createDocumentCache((
    sourceText: string,
    config: ProcessorConfig
): SourceOpeningEligibility[] => {
    const openings: SourceOpeningEligibility[] = [];
    const sourceLines = getDocumentLines(sourceText);
    let canOpenAtCurrentLine = true;
    let stackDepth = 0;

    for (const [lineIndex, sourceLine] of sourceLines.entries()) {
        const syntacticOpening = parseFencedDivOpening(sourceLine, config);
        const allowedOpening = canOpenAtCurrentLine
            ? syntacticOpening
            : null;
        const stackOpening = allowedOpening ||
            (config.enableReadableFencedDivSyntax !== false && stackDepth > 0 ? syntacticOpening : null);

        if (syntacticOpening) {
            openings.push({
                text: sourceLine.trim(),
                allowed: Boolean(allowedOpening),
                depth: stackDepth,
                lineIndex
            });
        }

        if (stackOpening) {
            stackDepth++;
            canOpenAtCurrentLine = true;
            continue;
        }

        if (isFencedDivClosing(sourceLine) && stackDepth > 0) {
            stackDepth--;
            canOpenAtCurrentLine = true;
            continue;
        }

        canOpenAtCurrentLine = allowsFencedDivOpeningAfterLine(sourceLine);
    }

    return openings;
});

function isOpeningAllowedBySource(
    lineText: string,
    sourceOpeningState: SourceOpeningState,
    consume: boolean,
    allowNonStrictNestedOpening: boolean = false
): boolean {
    const normalizedLine = lineText.trim();
    const startIndex = sourceOpeningState.index;

    for (let index = startIndex; index < sourceOpeningState.openings.length; index++) {
        const opening = sourceOpeningState.openings[index];
        if (opening.text !== normalizedLine) {
            continue;
        }

        if (consume) {
            sourceOpeningState.index = index + 1;
            sourceOpeningState.currentOpeningDepth = opening.depth;
            sourceOpeningState.lineIndex = Math.max(
                sourceOpeningState.lineIndex,
                opening.lineIndex + 1
            );
        }
        return opening.allowed || allowNonStrictNestedOpening;
    }

    return false;
}
