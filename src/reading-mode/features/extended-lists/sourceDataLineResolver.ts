import { parsePandocListMarker } from '../../../shared/utils/pandocListMarkers';

import { findFirstIndex } from '../../../shared/utils/textSearch';

import { ReadingModeContext } from '../../pipeline/types';
import { getDocumentListAnalysis } from '../../utils/documentAnalysis';
import {
    findSourceItemSubtreeEnd,
    parseNativeListLine
} from '../native-lists/sourceLine';

/** Match rendered list lines to source coordinates without mutating either representation. */
export function resolveSourceDataLines(
    lines: string[],
    context: ReadingModeContext,
    element?: Element,
    minimumSourceLine: number = 0,
    knownCandidateListLines?: Set<number>
): Array<number | undefined> {
    if (context.validationLines.length === 0) {
        return lines.map(() => undefined);
    }

    const sourceLines = context.validationLines;
    const candidateListLines = knownCandidateListLines ??
        getDocumentListAnalysis(sourceLines.join('\n'), context.config).candidateListLines ??
        new Set<number>();
    const bounds = getElementSourceBounds(element, context, sourceLines.length);
    const startLine = Math.max(bounds.startLine, minimumSourceLine);
    const endLine = getCandidateSourceEndLine(
        element,
        sourceLines,
        startLine,
        bounds.endLine
    );
    const sourceLinesByKey = getSourceLinesByKey(sourceLines, candidateListLines);
    const dataLines: Array<number | undefined> = [];
    let sourceIndex = startLine;

    for (const line of lines) {
        const matches = sourceLinesByKey.get(getLineKey(line)) ?? [];
        const matchIndex = matches[findFirstIndex(matches, sourceIndex)];
        if (matchIndex === undefined || matchIndex > endLine) {
            dataLines.push(undefined);
            continue;
        }

        dataLines.push(matchIndex);
        sourceIndex = matchIndex + 1;
    }

    return dataLines;
}

function getCandidateSourceEndLine(
    element: Element | undefined,
    sourceLines: string[],
    startLine: number,
    reportedEndLine: number
): number {
    if (!element?.instanceOf(HTMLLIElement)) {
        return reportedEndLine;
    }

    const owner = parseNativeListLine(sourceLines[startLine] ?? '');
    if (!owner) {
        return reportedEndLine >= startLine
            ? reportedEndLine
            : sourceLines.length - 1;
    }

    return Math.max(
        reportedEndLine,
        findSourceItemSubtreeEnd(startLine, owner.indentColumns, sourceLines)
    );
}

function getElementSourceBounds(
    element: Element | undefined,
    context: ReadingModeContext,
    sourceLineCount: number
): { startLine: number; endLine: number } {
    const fallback = { startLine: 0, endLine: sourceLineCount - 1 };
    if (!element || !context.sectionInfo) {
        return fallback;
    }

    const elementInfo = context.postProcessorContext.getSectionInfo?.(element);
    if (!elementInfo) {
        return fallback;
    }

    const absoluteBounds = {
        startLine: elementInfo.lineStart,
        endLine: elementInfo.lineEnd
    };
    if (areValidSourceBounds(absoluteBounds, sourceLineCount)) {
        return absoluteBounds;
    }

    const sectionRelativeBounds = {
        startLine: elementInfo.lineStart - context.sectionInfo.lineStart,
        endLine: elementInfo.lineEnd - context.sectionInfo.lineStart
    };
    return areValidSourceBounds(sectionRelativeBounds, sourceLineCount)
        ? sectionRelativeBounds
        : fallback;
}

function areValidSourceBounds(
    bounds: { startLine: number; endLine: number },
    sourceLineCount: number
): boolean {
    return bounds.startLine >= 0 &&
        bounds.endLine >= bounds.startLine &&
        bounds.endLine < sourceLineCount;
}

interface SourceLineIndex {
    candidateListLines: Set<number>;
    linesByKey: Map<string, number[]>;
}

const sourceLineIndexes = new WeakMap<string[], SourceLineIndex>();

/** Get the source lines for each key, which all elements of a document look up. */
function getSourceLinesByKey(
    sourceLines: string[],
    candidateListLines: Set<number>
): Map<string, number[]> {
    const known = sourceLineIndexes.get(sourceLines);
    if (known?.candidateListLines === candidateListLines) {
        return known.linesByKey;
    }
    const linesByKey = new Map<string, number[]>();
    sourceLines.forEach((line, index) => {
        if (parsePandocListMarker(line, true) && !candidateListLines.has(index)) {
            return;
        }
        const key = getLineKey(line);
        const lines = linesByKey.get(key);
        if (lines) {
            lines.push(index);
        } else {
            linesByKey.set(key, [index]);
        }
    });
    sourceLineIndexes.set(sourceLines, { candidateListLines, linesByKey });
    return linesByKey;
}

/** Rendered and source lines correspond if they have the same list marker, or no marker and the same text. */
function getLineKey(line: string): string {
    const marker = parsePandocListMarker(line, true);
    return marker
        ? `${marker.kind} ${marker.orderedGroup} ${line.slice(marker.markerStart, marker.markerEnd)}`
        : `text ${line.trim()}`;
}
