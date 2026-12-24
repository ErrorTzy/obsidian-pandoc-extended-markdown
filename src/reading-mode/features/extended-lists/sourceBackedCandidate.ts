import { ListPatterns } from '../../../shared/patterns';
import { ProcessorConfig } from '../../../shared/types/processorConfig';

import { ReadingModeContext } from '../../pipeline/types';
import { getDocumentDefinitionLists, getDocumentLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';
import type { PandocDefinitionListBlock } from '../definition-lists/sourceParser';
import { ReadingModeParser } from './lineParser';
import { resolveSourceDataLines } from './sourceDataLineResolver';

/** Resolve each rendered candidate independently while preserving document source order. */
export function resolveCandidateSourceDataLines(
    elements: Element[],
    context: ReadingModeContext,
    candidateListLines: Set<number>
): Map<Element, Array<number | undefined>> {
    const result = new Map<Element, Array<number | undefined>>();
    let nextDisjointSourceLine = 0;

    elements.forEach(element => {
        const lines = getTextWithLineBreaks(element).split('\n');
        const isNestedCandidate = Boolean(element.parentElement?.closest('p, li'));
        const dataLines = resolveSourceDataLines(
            lines,
            context,
            element,
            isNestedCandidate ? 0 : nextDisjointSourceLine,
            candidateListLines
        );
        result.set(element, dataLines);

        if (!isNestedCandidate) {
            const resolvedLines = dataLines.filter(
                (line): line is number => line !== undefined
            );
            if (resolvedLines.length > 0) {
                nextDisjointSourceLine = Math.max(...resolvedLines) + 1;
            }
        }
    });

    return result;
}

/** Get all text nodes of an element, with the source line of each line in them. */
export function getTextNodesWithSourceDataLines(
    container: Element,
    elementDataLines: Array<number | undefined> | undefined
): Array<{ node: Text; dataLines: Array<number | undefined> }> {
    const nodes: ReturnType<typeof getTextNodesWithSourceDataLines> = [];
    let startLine = 0;

    const visit = (node: Node): void => {
        if (node.nodeName === 'BR') {
            startLine++;
            return;
        }
        if (node.nodeType === Node.TEXT_NODE) {
            const firstLine = startLine;
            const lineBreaks = node.textContent?.match(/\n/g)?.length ?? 0;
            nodes.push({
                node: node as Text,
                dataLines: Array.from(
                    { length: lineBreaks + 1 },
                    (_, index) => elementDataLines?.[firstLine + index]
                )
            });
            startLine += lineBreaks;
            return;
        }
        node.childNodes.forEach(visit);
    };

    container.childNodes.forEach(visit);
    return nodes;
}

export function getStandaloneDefinitionListSource(
    text: string,
    context: ReadingModeContext
): string {
    const sectionText = context.sectionInfo?.text;
    if (!sectionText || sectionText === text) {
        return text;
    }

    const { blocks, isStandalone } = getDocumentDefinitionLists(sectionText, context.config);
    if (!isStandalone) {
        return text;
    }

    return matchesCompleteDefinitionListSection(text, blocks) ? sectionText : text;
}

function matchesCompleteDefinitionListSection(
    text: string,
    blocks: readonly PandocDefinitionListBlock[]
): boolean {
    const normalizedText = normalizeCandidateText(text);
    return blocks.every(block => {
        const requiredTexts = [...block.termTexts, ...block.definitionTexts]
            .map(normalizeCandidateText)
            .filter(requiredText => requiredText.length > 0);

        return requiredTexts.every(requiredText => normalizedText.includes(requiredText));
    });
}

export function shouldKeepSourceBackedDefinitionMarkerPlain(
    element: Element,
    context: ReadingModeContext
): boolean {
    if (
        context.config.enableDefinitionLists === false ||
        element.nodeName !== 'P' ||
        !(context.sectionInfo?.text || context.shownSource)
    ) {
        return false;
    }

    const markerTexts = getTextWithLineBreaks(element)
        .split('\n')
        .map(normalizeCandidateText)
        // Math, code, and images have no text, so that nothing is left after their marker.
        .filter(line => ListPatterns.isDefinitionMarker(line) ||
            ListPatterns.DEFINITION_MARKER_ONLY.test(line));
    if (markerTexts.length === 0) {
        return false;
    }

    // The host renderer owns source-backed markers because rendered marker text
    // has already lost source formatting such as emphasis.
    if (context.app || !context.sectionInfo) {
        return true;
    }

    const sourceLines = getDocumentLines(context.sectionInfo.text);
    const matchingSourceLineIndexes = sourceLines
        .map((line, index) => ({ line: normalizeCandidateText(line), index }))
        .filter(item => markerTexts.includes(item.line))
        .map(item => item.index);

    if (matchingSourceLineIndexes.length === 0) {
        return false;
    }

    const { blocks } = getDocumentDefinitionLists(context.sectionInfo.text, context.config);
    const isInBlock = (index: number): boolean => blocks.some(block =>
        index >= block.startLine && index <= block.endLine
    );
    const isInLazyContainerBlock = (index: number): boolean => blocks.some(block =>
        block.joinsLazyContainer && index >= block.startLine && index <= block.endLine
    );

    return matchingSourceLineIndexes.some(index =>
        !isInBlock(index) || isInLazyContainerBlock(index)
    );
}

export function applySourceDefinitionBoundaries(
    parsedLines: ReturnType<ReadingModeParser['parseLines']>,
    lines: string[],
    context: ReadingModeContext
): void {
    if (context.config.enableDefinitionLists === false || !context.sectionInfo?.text) {
        return;
    }

    parsedLines.forEach((parsedLine, index) => {
        if (
            parsedLine.type !== 'definition-item' ||
            isSourceLineInDefinitionBlock(
                lines[index],
                context.sectionInfo?.text ?? '',
                context.config
            )
        ) {
            return;
        }

        parsedLine.type = 'plain';
        parsedLine.metadata = undefined;
    });
}

function isSourceLineInDefinitionBlock(
    line: string,
    sourceText: string,
    config: ProcessorConfig
): boolean {
    return getDefinitionLineTexts(sourceText, config).get(normalizeCandidateText(line)) ?? true;
}

/** Whether any source line with a text is in a definition list, for the text of each line. */
const getDefinitionLineTexts = createDocumentCache((sourceText, config) => {
    const inDefinitionList = new Set(getDocumentDefinitionLists(sourceText, config).blocks
        .flatMap(({ startLine, endLine }) =>
            Array.from({ length: endLine - startLine + 1 }, (_, index) => startLine + index)));
    const texts = new Map<string, boolean>();
    getDocumentLines(sourceText).forEach((sourceLine, index) => {
        const text = normalizeCandidateText(sourceLine);
        texts.set(text, inDefinitionList.has(index) || texts.get(text) === true);
    });
    return texts;
});

function normalizeCandidateText(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
}

/** Read visible candidate text while preserving rendered line breaks and skipping code. */
export function getTextWithLineBreaks(elem: Element): string {
    const parts: string[] = [];
    elem.childNodes.forEach(node => appendNodeText(node, parts));
    return parts.join('');
}

function appendNodeText(node: Node, parts: string[]): void {
    if (node.nodeName === 'BR') {
        parts.push('\n');
        return;
    }

    if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent || '');
        return;
    }

    if (node.nodeType === Node.ELEMENT_NODE && !isCodeElement(node as Element)) {
        node.childNodes.forEach(child => appendNodeText(child, parts));
    }
}

function isCodeElement(element: Element): boolean {
    return element.nodeName === 'CODE' || element.nodeName === 'PRE';
}
