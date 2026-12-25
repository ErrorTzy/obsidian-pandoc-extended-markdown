import { pluginStateManager } from '../../../core/state/pluginStateManager';
import { FencedDivAttributes, FencedDivReference } from '../../../shared/types/fencedDivTypes';
import { ProcessorConfig } from '../../../shared/types/processorConfig';
import { createFencedDivElement } from '../../../shared/rendering/fencedDivElement';
import { BlockContent } from '../../../shared/utils/blockContent';
import { allowsFencedDivOpeningAfterLine, isFencedDivClosing } from '../../../live-preview/pipeline/structural/fencedDiv/parser';
import {
    FencedDivTypeCounters,
    createFencedDivReferenceMetadata,
    createFencedDivReferenceFromMetadata,
    getFencedDivTitle
} from '../../../shared/utils/fencedDivReferenceMetadata';

import { findTextCandidates } from '../../utils/domUtils';
import { isBeforeInDocument } from '../../utils/previewSections';
import { isInEmbed } from '../../utils/sectionContent';
import {
    CANDIDATE_SELECTOR,
    appendBlockToFencedDiv,
    appendContentLine,
    appendRenderedLineNode,
    getCandidateBlock,
    getTextWithLineBreaks,
    insertFencedDiv,
    isRenderedBlock,
    replaceCandidateWithFragments,
    shouldSkipElement,
    splitCandidateIntoLines
} from './candidateDom';
import { processListWithCapturedClosing } from './capturedListClosing';
import { addFencedDivContent, closeFencedDiv, referToContent } from './divContent';
import {
    hydrateRenderedFencedDivLabels,
    processHydratedFencedDivReferences
} from './rendering';
import {
    createSourceOpeningState,
    getAllowedFencedDivOpening
} from './sourceOpenings';
import {
    ActiveFencedDiv,
    CapturedListClosingSignatures,
    CandidateLine,
    MultilineCandidateResult,
    PreparedFencedDiv,
    SourceOpeningState
} from './types';

interface PendingSectionProcessing {
    timeout: number;
    complete: () => void;
}

interface FencedDivProcessingOptions {
    capturedListClosingSignatures?: CapturedListClosingSignatures;
    isCurrent?: () => boolean;
}

const pendingSectionProcessing = new WeakMap<HTMLElement, PendingSectionProcessing>();
const chunkStacks = new Map<string, ActiveFencedDiv[]>();
const chunkLastProcessedFenceWasClosing = new Map<string, boolean>();
const documentTypeCounters = new Map<string, FencedDivTypeCounters>();

export function scheduleFencedDivProcessing(
    element: HTMLElement,
    docPath: string,
    config: ProcessorConfig,
    sourceText?: string,
    options: FencedDivProcessingOptions = {}
): Promise<void> {
    if (config.enableFencedDivs === false) {
        return Promise.resolve();
    }

    const section = findSectionContainer(element);
    const process = (root: HTMLElement): void => {
        if (options.isCurrent?.() === false) {
            return;
        }
        processFencedDivs(
            root,
            docPath,
            config,
            true,
            sourceText,
            options.capturedListClosingSignatures
        );
        scheduleFencedDivLabelHydration(root, docPath, config);
    };
    if (!section) {
        process(element);
        return Promise.resolve();
    }

    const pending = pendingSectionProcessing.get(section);
    if (pending !== undefined) {
        window.clearTimeout(pending.timeout);
        pending.complete();
    }

    return new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => {
            pendingSectionProcessing.delete(section);
            try {
                process(section);
                resolve();
            } catch (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
            }
        }, 0);
        pendingSectionProcessing.set(section, { timeout, complete: resolve });
    });
}

/** Get the element which holds the sections of a note, but not of one which it is embedded in. */
function findSectionContainer(element: HTMLElement): HTMLElement | null {
    const container = element.closest<HTMLElement>('.markdown-preview-section, .internal-embed');
    return container?.matches('.internal-embed') ? null : container;
}

function scheduleFencedDivLabelHydration(
    element: HTMLElement,
    docPath: string,
    config: ProcessorConfig
): void {
    if (config.enableFencedDivExtras === false) {
        return;
    }

    window.setTimeout(() => {
        const labels = pluginStateManager.getDocumentCounters(docPath).fencedDivLabels;
        hydrateRenderedFencedDivLabels(element, labels);
        processHydratedFencedDivReferences(element, docPath, config);
    }, 0);
}

export function processFencedDivs(
    element: HTMLElement,
    docPath: string,
    config: ProcessorConfig,
    preserveStack: boolean = false,
    sourceText?: string,
    capturedListClosingSignatures?: CapturedListClosingSignatures
): void {
    if (config.enableFencedDivs === false) {
        return;
    }

    const stack = preserveStack ? getChunkStack(docPath, element) : [];
    const labels = pluginStateManager.getDocumentCounters(docPath).fencedDivLabels;
    if (shouldResetDocumentCounters(element, preserveStack, stack)) {
        labels.clear();
        documentTypeCounters.set(docPath, new Map());
    }
    const typeCounters = getDocumentTypeCounters(docPath);
    // Reading a whole note again for each part which Obsidian adds takes long.
    const candidates = sourceText?.includes(':::') === false && stack.length === 0
        ? []
        : findTextCandidates(element, CANDIDATE_SELECTOR);
    // Everything before a div which is still open from the last time was processed then.
    const openDiv = stack[stack.length - 1]?.contentElement;
    const isBeforeOpenDiv = (candidate: Element): boolean =>
        openDiv !== undefined && isBeforeInDocument(candidate, openDiv);
    const sourceOpeningState = sourceText
        ? createSourceOpeningState(sourceText, config, capturedListClosingSignatures)
        : undefined;
    let canOpenAtCurrentLine = true;
    let lastProcessedFenceWasClosing = preserveStack
        ? chunkLastProcessedFenceWasClosing.get(docPath) ?? false
        : false;

    for (const candidate of candidates) {
        if (shouldSkipElement(candidate, element) || isBeforeOpenDiv(candidate) ||
            // An embedded note is processed on its own, and has its own divs.
            isInEmbed(candidate, element)) {
            continue;
        }
        if (isRenderedBlock(candidate)) {
            appendBlockToFencedDiv(candidate, stack);
            canOpenAtCurrentLine = true;
            lastProcessedFenceWasClosing = false;
            continue;
        }

        const lineText = getTextWithLineBreaks(candidate);
        if (candidate.matches('li') && stack.length > 0 &&
            processListWithCapturedClosing(
                candidate,
                stack,
                sourceOpeningState
            )) {
            canOpenAtCurrentLine = true;
            lastProcessedFenceWasClosing = true;
            continue;
        }
        if (!lineText.includes('\n')) {
            synchronizeSourceClosingsBeforeRenderedLine(
                stack,
                sourceOpeningState,
                lineText,
                lastProcessedFenceWasClosing || previousRenderedCandidateWasClosing(candidate)
            );
        }
        const multilineResult = processMultilineCandidate(
            candidate,
            lineText,
            stack,
            labels,
            config,
            typeCounters,
            canOpenAtCurrentLine,
            sourceOpeningState
        );
        if (multilineResult.processed) {
            canOpenAtCurrentLine = multilineResult.canOpenAtNextLine;
            lastProcessedFenceWasClosing = multilineResult.lastProcessedFenceWasClosing;
            continue;
        }

        const opening = getAllowedFencedDivOpening(
            lineText,
            config,
            canOpenAtCurrentLine,
            sourceOpeningState,
            true,
            stack.length > 0
        );
        if (opening) {
            if (!lastProcessedFenceWasClosing) {
                synchronizeStackToSourceOpeningDepth(stack, sourceOpeningState);
            }
            const fencedDiv = prepareFencedDivOpening(opening, stack, labels, typeCounters, config);

            insertFencedDiv(candidate, fencedDiv.block, stack);
            stack.push({
                contentElement: fencedDiv.contentElement,
                content: BlockContent.start(stack[stack.length - 1]?.content),
                reference: fencedDiv.reference,
                isReferenced: false
            });
            canOpenAtCurrentLine = true;
            lastProcessedFenceWasClosing = false;
            continue;
        }

        if (isFencedDivClosing(lineText) && stack.length > 0) {
            closeFencedDiv(stack);
            candidate.remove();
            advanceSourcePastRenderedLine(sourceOpeningState, lineText);
            canOpenAtCurrentLine = true;
            lastProcessedFenceWasClosing = true;
            continue;
        }

        if (stack.length > 0) {
            addFencedDivContent(stack, lineText);
            stack[stack.length - 1].contentElement.appendChild(getCandidateBlock(candidate));
        }
        if (lineText.trim()) {
            lastProcessedFenceWasClosing = false;
        }
        advanceSourcePastRenderedLine(sourceOpeningState, lineText);
        canOpenAtCurrentLine = nextOpeningEligibility(sourceOpeningState, lineText);
    }

    if (config.enableFencedDivExtras !== false) {
        hydrateRenderedFencedDivLabels(element, labels);
    }

    if (preserveStack) {
        if (stack.length === 0) {
            chunkStacks.delete(docPath);
            chunkLastProcessedFenceWasClosing.delete(docPath);
        } else {
            chunkLastProcessedFenceWasClosing.set(docPath, lastProcessedFenceWasClosing);
        }
    }
}

/** Get the divs which are still open, unless they are of another view of the same note. */
function getChunkStack(docPath: string, element: HTMLElement): ActiveFencedDiv[] {
    let stack = chunkStacks.get(docPath);
    if (!stack || (stack.length > 0 && getView(stack[0].contentElement) !== getView(element))) {
        stack = [];
        chunkStacks.set(docPath, stack);
        chunkLastProcessedFenceWasClosing.delete(docPath);
    }

    return stack;
}

function getView(element: HTMLElement): Node {
    return element.closest('.markdown-preview-view') ?? element.getRootNode();
}

function getDocumentTypeCounters(docPath: string): FencedDivTypeCounters {
    let counters = documentTypeCounters.get(docPath);
    if (!counters) {
        counters = new Map();
        documentTypeCounters.set(docPath, counters);
    }

    return counters;
}

function shouldResetDocumentCounters(
    element: HTMLElement,
    preserveStack: boolean,
    stack: ActiveFencedDiv[]
): boolean {
    if (stack.length > 0) {
        return false;
    }

    const section = element.classList.contains('markdown-preview-section')
        ? element
        : element.closest<HTMLElement>('.markdown-preview-section');
    if (!section) {
        return true;
    }

    const previousSection = section.previousElementSibling;
    if (preserveStack && previousSection?.classList.contains('markdown-preview-section')) {
        return false;
    }

    return !previousSection?.classList.contains('markdown-preview-section');
}

function processMultilineCandidate(
    candidate: Element,
    text: string,
    stack: ActiveFencedDiv[],
    labels: Map<string, FencedDivReference>,
    config: ProcessorConfig,
    typeCounters: FencedDivTypeCounters,
    initialCanOpenAtCurrentLine: boolean,
    sourceOpeningState?: SourceOpeningState
): MultilineCandidateResult {
    // Native list items own nested live DOM. They must be reconciled through
    // the source-backed list path, never flattened into paragraph fragments.
    if (candidate.matches('li') || !text.includes('\n')) {
        return {
            processed: false,
            canOpenAtNextLine: initialCanOpenAtCurrentLine,
            lastProcessedFenceWasClosing: false
        };
    }

    const lines = splitCandidateIntoLines(candidate);
    if (!multilineCandidateHasProcessableFence(
        lines,
        config,
        initialCanOpenAtCurrentLine,
        stack.length,
        sourceOpeningState
    )) {
        return {
            processed: false,
            canOpenAtNextLine: initialCanOpenAtCurrentLine,
            lastProcessedFenceWasClosing: false
        };
    }

    const fragments: Node[] = [];
    let canOpenAtCurrentLine = initialCanOpenAtCurrentLine;
    let processedFence = false;
    let lastProcessedFenceWasClosing = false;

    for (const line of lines) {
        synchronizeSourceClosingsBeforeRenderedLine(
            stack,
            sourceOpeningState,
            line.text,
            lastProcessedFenceWasClosing
        );
        const opening = getAllowedFencedDivOpening(
            line.text,
            config,
            canOpenAtCurrentLine,
            sourceOpeningState,
            true,
            stack.length > 0
        );
        if (opening) {
            if (!lastProcessedFenceWasClosing) {
                synchronizeStackToSourceOpeningDepth(stack, sourceOpeningState);
            }
            const fencedDiv = prepareFencedDivOpening(opening, stack, labels, typeCounters, config);

            appendRenderedLineNode(fencedDiv.block, fragments, stack);
            stack.push({
                contentElement: fencedDiv.contentElement,
                content: BlockContent.start(stack[stack.length - 1]?.content),
                reference: fencedDiv.reference,
                isReferenced: false
            });
            canOpenAtCurrentLine = true;
            processedFence = true;
            lastProcessedFenceWasClosing = false;
            continue;
        }

        if (isFencedDivClosing(line.text) && stack.length > 0) {
            closeFencedDiv(stack);
            advanceSourcePastRenderedLine(sourceOpeningState, line.text);
            canOpenAtCurrentLine = true;
            processedFence = true;
            lastProcessedFenceWasClosing = true;
            continue;
        }

        appendContentLine(line, fragments, stack);
        if (line.text.trim()) {
            lastProcessedFenceWasClosing = false;
        }
        advanceSourcePastRenderedLine(sourceOpeningState, line.text);
        canOpenAtCurrentLine = nextOpeningEligibility(sourceOpeningState, line.text);
    }

    if (!processedFence) {
        return {
            processed: false,
            canOpenAtNextLine: canOpenAtCurrentLine,
            lastProcessedFenceWasClosing
        };
    }

    stack.forEach(referToContent);
    replaceCandidateWithFragments(candidate, fragments);
    return {
        processed: true,
        canOpenAtNextLine: canOpenAtCurrentLine,
        lastProcessedFenceWasClosing
    };
}

function multilineCandidateHasProcessableFence(
    lines: CandidateLine[],
    config: ProcessorConfig,
    initialCanOpenAtCurrentLine: boolean,
    initialStackDepth: number,
    sourceOpeningState?: SourceOpeningState
): boolean {
    let canOpenAtCurrentLine = initialCanOpenAtCurrentLine;
    let stackDepth = initialStackDepth;

    for (const line of lines) {
        const opening = getAllowedFencedDivOpening(
            line.text,
            config,
            canOpenAtCurrentLine,
            sourceOpeningState,
            false,
            stackDepth > 0
        );
        if (opening) {
            stackDepth++;
            canOpenAtCurrentLine = true;
            return true;
        }

        if (isFencedDivClosing(line.text) && stackDepth > 0) {
            stackDepth--;
            canOpenAtCurrentLine = true;
            return true;
        }

        canOpenAtCurrentLine = nextOpeningEligibility(sourceOpeningState, line.text);
    }

    return false;
}

function nextOpeningEligibility(
    sourceOpeningState: SourceOpeningState | undefined,
    lineText: string
): boolean {
    return sourceOpeningState ? allowsFencedDivOpeningAfterLine(lineText) : true;
}

function synchronizeSourceClosingsBeforeRenderedLine(
    stack: ActiveFencedDiv[],
    sourceOpeningState: SourceOpeningState | undefined,
    renderedLine: string,
    lastProcessedFenceWasClosing: boolean
): void {
    if (!sourceOpeningState || lastProcessedFenceWasClosing || isFencedDivClosing(renderedLine)) {
        return;
    }

    while (sourceOpeningState.lineIndex < sourceOpeningState.sourceLines.length) {
        const sourceLine = sourceOpeningState.sourceLines[sourceOpeningState.lineIndex];
        const trimmedSourceLine = sourceLine.trim();

        if (isObsidianCommentDelimiter(trimmedSourceLine)) {
            sourceOpeningState.inObsidianComment = !sourceOpeningState.inObsidianComment;
            sourceOpeningState.lineIndex++;
            continue;
        }

        if (sourceOpeningState.inObsidianComment) {
            closeSourceFence(stack, sourceOpeningState, sourceLine);
            sourceOpeningState.lineIndex++;
            continue;
        }

        if (!trimmedSourceLine) {
            sourceOpeningState.lineIndex++;
            continue;
        }

        if (sourceLineMatchesRenderedLine(sourceLine, renderedLine)) {
            return;
        }

        return;
    }
}

function closeSourceFence(
    stack: ActiveFencedDiv[],
    sourceOpeningState: SourceOpeningState,
    sourceLine: string
): void {
    if (!isFencedDivClosing(sourceLine) || stack.length === 0) {
        return;
    }

    closeFencedDiv(stack);
    sourceOpeningState.currentOpeningDepth = stack.length;
}

function advanceSourcePastRenderedLine(
    sourceOpeningState: SourceOpeningState | undefined,
    renderedLine: string
): void {
    if (!sourceOpeningState || !renderedLine.trim()) {
        return;
    }

    while (sourceOpeningState.lineIndex < sourceOpeningState.sourceLines.length) {
        const sourceLine = sourceOpeningState.sourceLines[sourceOpeningState.lineIndex];
        const trimmedSourceLine = sourceLine.trim();

        if (!trimmedSourceLine || isObsidianCommentDelimiter(trimmedSourceLine)) {
            return;
        }

        if (isFencedDivClosing(sourceLine) || sourceLineMatchesRenderedLine(sourceLine, renderedLine)) {
            sourceOpeningState.lineIndex++;
        }
        return;
    }
}

function isObsidianCommentDelimiter(lineText: string): boolean {
    return lineText === '%%';
}

function previousRenderedCandidateWasClosing(candidate: Element): boolean {
    const previous = findPreviousRenderedCandidate(candidate);
    if (!previous) {
        return false;
    }

    return isFencedDivClosing(getTextWithLineBreaks(previous));
}

function findPreviousRenderedCandidate(candidate: Element): Element | null {
    const previousSibling = candidate.previousElementSibling;
    if (previousSibling) {
        return findLastCandidate(previousSibling) || previousSibling;
    }

    const parentPreviousSibling = candidate.parentElement?.previousElementSibling;
    if (!parentPreviousSibling) {
        return null;
    }

    return findLastCandidate(parentPreviousSibling) || parentPreviousSibling;
}

function findLastCandidate(element: Element): Element | null {
    const candidates = element.querySelectorAll('p, li');
    return candidates[candidates.length - 1] ?? null;
}

function sourceLineMatchesRenderedLine(sourceLine: string, renderedLine: string): boolean {
    const sourceWords = getComparableWords(sourceLine);
    const renderedWords = getComparableWords(renderedLine);

    if (renderedWords.length === 0) {
        return sourceWords.length === 0;
    }

    return renderedWords.every(word => sourceWords.includes(word));
}

function getComparableWords(text: string): string[] {
    return text
        .toLowerCase()
        .match(/[a-z0-9]+/g) || [];
}

function synchronizeStackToSourceOpeningDepth(
    stack: ActiveFencedDiv[],
    sourceOpeningState: SourceOpeningState | undefined
): void {
    const sourceDepth = sourceOpeningState?.currentOpeningDepth;
    if (sourceDepth === undefined) {
        return;
    }

    while (stack.length > sourceDepth) {
        closeFencedDiv(stack);
    }
}

function prepareFencedDivOpening(
    opening: FencedDivAttributes,
    stack: ActiveFencedDiv[],
    labels: Map<string, FencedDivReference>,
    typeCounters: FencedDivTypeCounters,
    config: ProcessorConfig
): PreparedFencedDiv {
    const renderExtendedTitle = config.enableFencedDivExtras !== false;
    const title = getFencedDivTitle(opening);
    const metadata = createFencedDivReferenceMetadata(
        renderExtendedTitle ? title : '',
        renderExtendedTitle ? opening.classes : [],
        typeCounters
    );
    const existingReference = opening.id
        ? labels.get(opening.id)
        : undefined;
    const reference = existingReference || createFencedDivReferenceFromMetadata(
        opening.id || '',
        opening.classes,
        0,
        '',
        metadata
    );
    const fencedDiv = createFencedDivElement(
        opening.id,
        opening.classes,
        stack.length + 1,
        renderExtendedTitle ? title : '',
        renderExtendedTitle ? reference.blockTitleText : ''
    );

    if (opening.id && !existingReference) {
        labels.set(opening.id, reference);
    }

    return {
        block: fencedDiv.block,
        contentElement: fencedDiv.content,
        reference
    };
}
