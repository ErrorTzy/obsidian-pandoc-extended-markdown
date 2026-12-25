import { MarkdownPostProcessorContext } from 'obsidian';

import { CSS_CLASSES } from '../../../core/constants';
import { getSectionInfo } from '../../../shared/types/obsidian-extended';
import { ProcessorConfig } from '../../../shared/types/processorConfig';

import { RenderContext } from '../extended-lists/lineRenderer';
import { ReadingModeContext } from '../../pipeline/types';
import { getTableSource } from '../tables/tableSource';
import { getDocumentLines, getFootnoteLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';
import { PreviewSections } from '../../utils/previewSections';
import { getSectionContent, replaceSectionContent } from '../../utils/sectionContent';
import {
    type DefinitionBlockLists,
    HostDefinitionLists,
    SourceDefinitionLists
} from './definitionBlockLists';
import {
    extractDroppedDefinitionTerm,
    findLazyDefinitionCandidates,
    getDefinitionListBlockCandidate,
    getDefinitionLists,
    getSingleDefinitionList,
    isCanonicalDefinitionBlockCandidate
} from './definitionCandidateMatcher';
import {
    type DefinitionDomSignature,
    normalizeCandidateText
} from './definitionSignature';
import { ElementTexts } from './elementTexts';
import { markLastList } from './emptiedSections';
import {
    canReplaceLazyContainerDefinition,
    normalizeInactiveLazyDefinitions,
    replaceLazyContainerDefinition,
    restoreInactiveLazyDefinitions
} from './inactiveLazyDefinitionNormalizer';
import { reconcileNativeListDefinition } from './nativeListReconciler';
import { RenderedDefinitions } from './renderedDefinitions';
import { rememberInsertedList, selectShownBlocks } from './shownDefinitionBlocks';
import {
    findPandocDefinitionListBlocks,
    isStandalonePandocDefinitionList,
    PandocDefinitionListBlock
} from '../../../shared/utils/definitionListParser';

/** Text which is shown as it is, unlike formatting, math, and dashes. */
const PLAIN_TEXT = /^[\p{L}\p{N} ]+$/u;

interface DefinitionBlockSets {
    readonly active: readonly Readonly<PandocDefinitionListBlock>[];
    readonly inactiveLazy: readonly Readonly<PandocDefinitionListBlock>[];
    /** Blocks in footnotes, which are shown elsewhere than their source. */
    readonly inFootnotes: ReadonlySet<PandocDefinitionListBlock>;
    /** Whether the element shows nothing else than the active blocks. */
    readonly isStandalone: boolean;
}

// Public orchestration: prefer source-backed reconstruction when source is available.
export function normalizeExistingDefinitionLists(
    element: HTMLElement,
    context?: MarkdownPostProcessorContext,
    config?: ProcessorConfig,
    renderContext?: RenderContext,
    fullSourceText?: string
): void {
    if (context && config && normalizeDefinitionListsFromSource(element, context, config, renderContext, fullSourceText)) {
        return;
    }

    normalizeDefinitionListsFromDom(element);
}

export async function normalizeExistingDefinitionListsWithHost(
    element: HTMLElement,
    context: ReadingModeContext,
    fullSourceText: string,
    isCurrent: () => boolean = () => true
): Promise<void> {
    const root = getReplacementRoot(element);
    const preview = PreviewSections.read(context.app, root);
    // The file can be older than an open note, and then has other lines than its sections.
    const sourceText = preview?.text ?? fullSourceText;
    context.fullSource = sourceText;
    const blocks = preview
        ? getSectionBlockSets(sourceText, context.config)
        : getDefinitionBlockSets(sourceText, context.config);
    const usedCandidates = new Set<HTMLElement>();
    const shownBlocks = preview
        ? {
            ...blocks,
            inactiveLazy: blocks.inactiveLazy.filter(block => blocks.inFootnotes.has(block) ||
                preview.find(block.startLine, block.endLine).elements.length > 0),
            active: selectShownBlocks(blocks.active, blocks.inFootnotes, preview, usedCandidates)
        }
        : selectMentionedBlocks(blocks, root);
    const lists = new HostDefinitionLists(context, root, preview);
    let required = [...shownBlocks.inactiveLazy, ...shownBlocks.active]
        .filter(block => !HostDefinitionLists.hasSignature(block));

    do {
        if (!isCurrent() || !await lists.render(required) || !isCurrent()) {
            return;
        }
        normalizePreparedDefinitionLists(
            root,
            sourceText,
            preview,
            shownBlocks,
            lists,
            new Set(usedCandidates)
        );
        if (preview) {
            markLastList(preview);
            preview.measureChanged();
        }
        required = lists.takeMissing();
    } while (required.length > 0);
}

/** Show the source of all lists again, for a note which does not have any anymore. */
export function removeDefinitionLists(root: HTMLElement, app: unknown): void {
    const preview = PreviewSections.read(app, root);
    if (preview) {
        selectShownBlocks([], new Set(), preview, new Set());
        preview.measureChanged();
    }
}

/**
 * Leave out blocks whose terms an element does not have. It can be an embed with the whole note,
 * but also a table cell, for which rendering all lists of the note would take far too long.
 */
function selectMentionedBlocks(blocks: DefinitionBlockSets, root: HTMLElement): DefinitionBlockSets {
    const text = normalizeCandidateText(root.textContent ?? '');
    const isMentioned = ({ termTexts }: PandocDefinitionListBlock): boolean =>
        termTexts.every(term => !PLAIN_TEXT.test(term) ||
            text.includes(normalizeCandidateText(term)));
    const active = blocks.active.filter(isMentioned);
    return {
        ...blocks,
        active,
        inactiveLazy: blocks.inactiveLazy.filter(isMentioned),
        isStandalone: blocks.isStandalone && active.length === blocks.active.length
    };
}

/** Whether a note has a definition list, or one which other settings would make. */
export function hasDefinitionLists(sourceText: string, config: ProcessorConfig): boolean {
    const { active, inactiveLazy } = getDefinitionBlockSets(sourceText, config);
    return active.length > 0 || inactiveLazy.length > 0;
}

function normalizeDefinitionListsFromSource(
    element: HTMLElement,
    context: MarkdownPostProcessorContext,
    config: ProcessorConfig,
    renderContext?: RenderContext,
    fullSourceText?: string
): boolean {
    const sectionInfo = fullSourceText ? null : getSourceSectionInfo(element, context);
    const sourceText = fullSourceText ?? sectionInfo?.text;
    if (!sourceText) {
        return false;
    }

    const blocks = getDefinitionBlockSets(sourceText, config);
    normalizePreparedDefinitionLists(
        getReplacementRoot(element),
        sourceText,
        null,
        { ...blocks, isStandalone: blocks.isStandalone && Boolean(fullSourceText) },
        new SourceDefinitionLists(renderContext ?? { strictLineBreaks: config.strictLineBreaks }),
        new Set()
    );
    return true;
}

function normalizePreparedDefinitionLists(
    root: HTMLElement,
    sourceText: string,
    preview: PreviewSections | null,
    blocks: DefinitionBlockSets,
    lists: DefinitionBlockLists,
    usedCandidates: Set<HTMLElement>
): void {
    restoreInactiveLazyDefinitions(root, sourceText, blocks.inactiveLazy);
    const texts = new ElementTexts(root);
    normalizeInactiveLazyDefinitions(root, blocks.inactiveLazy, lists, usedCandidates, texts);

    if (blocks.isStandalone && !preview) {
        replaceWithDefinitionLists(root, blocks.active, lists);
        return;
    }
    const rendered = new RenderedDefinitions(root, preview);
    blocks.active.forEach(block => {
        const list = replaceDefinitionListContent(
            root, block, lists, usedCandidates, rendered, texts);
        if (list) {
            rendered.handleInsertion(list);
        }
    });
}

/** Show nothing but the lists of some blocks, unless that is so already. */
function replaceWithDefinitionLists(
    root: HTMLElement,
    blocks: DefinitionBlockSets['active'],
    lists: DefinitionBlockLists
): void {
    const children = Array.from(root.children) as HTMLElement[];
    if (children.length === blocks.length && children.every((child, index) =>
        child.matches(`dl.${CSS_CLASSES.DEFINITION_LIST}`) &&
        isCanonicalDefinitionBlockCandidate([child], lists.getSignature(blocks[index])))) {
        return;
    }
    const replacements = blocks.map(block => lists.takeList(block));
    if (replacements.every((list): list is HTMLElement => list !== null)) {
        root.replaceChildren(...replacements);
    }
}

/** Cached, because every change of the rendered content asks for the same blocks again. */
const getDefinitionBlockSets = createDocumentCache((sourceText, config): DefinitionBlockSets => {
    const active = findPandocDefinitionListBlocks(sourceText, config);
    const inactiveLazy = config.enableListsWithoutPrecedingBlankline
        ? findPandocDefinitionListBlocks(sourceText, {
            enableListsWithoutPrecedingBlankline: false
        }).filter(block => block.joinsLazyContainer)
        : [];
    return {
        active,
        inactiveLazy,
        inFootnotes: findBlocksInFootnotes(sourceText, [...active, ...inactiveLazy]),
        isStandalone: isStandalonePandocDefinitionList(sourceText, active) &&
            active.every(block => !block.joinsLazyContainer)
    };
});

/**
 * Leave out the lists which are rendered along with the section or footnote they are in, as those
 * in quotes and list items are.
 */
const getSectionBlockSets = createDocumentCache((sourceText, config): DefinitionBlockSets => {
    const sets = getDefinitionBlockSets(sourceText, config);
    const { blocks, notes } = getTableSource(sourceText, config);
    const rendered = [
        ...blocks,
        ...notes.map(({ line, text }) => ({ startLine: line, endLine: line + text.split('\n').length - 1 }))
    ];
    const isLeft = ({ startLine, endLine }: PandocDefinitionListBlock): boolean =>
        !rendered.some(block => block.startLine <= endLine && block.endLine >= startLine);
    return rendered.length === 0 ? sets : {
        ...sets,
        active: sets.active.filter(isLeft),
        inactiveLazy: sets.inactiveLazy.filter(isLeft)
    };
});

function findBlocksInFootnotes(
    sourceText: string,
    blocks: readonly PandocDefinitionListBlock[]
): Set<PandocDefinitionListBlock> {
    if (blocks.length === 0) {
        return new Set();
    }
    const footnoteLines = getFootnoteLines(getDocumentLines(sourceText));
    return new Set(blocks.filter(({ startLine }) => footnoteLines.has(startLine)));
}

// DOM-only compatibility path used when the host cannot provide source text.
function normalizeDefinitionListsFromDom(element: HTMLElement): void {
    const lists = getDefinitionLists(element);
    lists.forEach(list => {
        const firstTerm = list.querySelector('dt');
        if (!firstTerm || firstTerm.textContent?.trim()) {
            return;
        }

        const termText = extractDroppedDefinitionTerm(list);
        if (termText) {
            firstTerm.textContent = termText;
        }
    });
}

function getSourceSectionInfo(
    element: HTMLElement,
    context: MarkdownPostProcessorContext
): ReturnType<MarkdownPostProcessorContext['getSectionInfo']> {
    const section = getMarkdownSection(element);
    return safeGetContextSectionInfo(context, element) ??
        safeGetContextSectionInfo(context, section) ??
        safeGetDomSectionInfo(section);
}

function safeGetContextSectionInfo(
    context: MarkdownPostProcessorContext,
    element: HTMLElement | null
): ReturnType<MarkdownPostProcessorContext['getSectionInfo']> {
    if (!element || typeof context.getSectionInfo !== 'function') {
        return null;
    }

    try {
        return context.getSectionInfo(element);
    } catch {
        return null;
    }
}

function safeGetDomSectionInfo(
    section: HTMLElement | null
): ReturnType<MarkdownPostProcessorContext['getSectionInfo']> {
    if (!section || typeof getSectionInfo !== 'function') {
        return null;
    }

    return getSectionInfo(section);
}

function getReplacementRoot(element: HTMLElement): HTMLElement {
    return getMarkdownSection(element) ?? element;
}

function getMarkdownSection(element: HTMLElement): HTMLElement | null {
    if (element.classList.contains('markdown-preview-section')) {
        return element;
    }

    return element.closest('.markdown-preview-section');
}

// Source-backed active definition-list replacement. Returns the list if it was inserted.
function replaceDefinitionListContent(
    root: HTMLElement,
    block: PandocDefinitionListBlock,
    lists: DefinitionBlockLists,
    usedCandidates: Set<HTMLElement>,
    rendered: RenderedDefinitions,
    texts: ElementTexts
): HTMLElement | null {
    const signature = lists.getSignature(block);
    if (block.nativeListParentIndex !== undefined) {
        return replaceNativeListDefinition(root, block, lists, signature, usedCandidates, texts);
    }

    const candidates = block.joinsLazyContainer
        ? findLazyDefinitionCandidates(root, block, usedCandidates, signature, texts)
        : rendered.find(block, usedCandidates, signature);
    if (candidates.length === 0) {
        return null;
    }

    candidates.forEach(candidate => usedCandidates.add(candidate));
    const replacesLazyContainer = block.joinsLazyContainer &&
        canReplaceLazyContainerDefinition(candidates, signature);
    const [firstCandidate, ...extraCandidates] = candidates;
    if (!replacesLazyContainer && isCanonicalDefinitionBlockCandidate([firstCandidate], signature)) {
        const shownList = getSingleDefinitionList(firstCandidate);
        if (shownList && extraCandidates.length > 0) {
            rendered.remove(extraCandidates, shownList);
            rememberInsertedList(shownList, block);
        }
        return null;
    }

    const list = lists.takeList(block);
    if (!list) {
        return null;
    }
    let original: Node[] = [];
    if (replacesLazyContainer) {
        replaceLazyContainerDefinition(candidates, list, block);
    } else if (firstCandidate === root) {
        root.replaceChildren(list);
    } else {
        const wrapper = getLayoutWrapper(firstCandidate);
        original = wrapper ? getSectionContent(wrapper) : [firstCandidate];
        replaceDefinitionListCandidate(firstCandidate, [list]);
        const removed = rendered.remove(extraCandidates, list);
        original.push(...wrapper ? [] : removed);
    }
    markInsertedList(root, list, block, usedCandidates, original);
    return list;
}

function markInsertedList(
    root: HTMLElement,
    list: HTMLElement,
    block: PandocDefinitionListBlock,
    usedCandidates: Set<HTMLElement>,
    original?: Node[]
): void {
    if (root.contains(list)) {
        rememberInsertedList(list, block, original);
        usedCandidates.add(getDefinitionListBlockCandidate(list, root));
    }
}

function replaceNativeListDefinition(
    root: HTMLElement,
    block: PandocDefinitionListBlock,
    lists: DefinitionBlockLists,
    signature: DefinitionDomSignature,
    usedCandidates: Set<HTMLElement>,
    texts: ElementTexts
): HTMLElement | null {
    const insertedList = reconcileNativeListDefinition({
        takeReplacement: () => lists.takeList(block),
        sourceLine: block.nativeListParentIndex as number,
        usedCandidates,
        signature,
        texts
    });
    if (insertedList) {
        markInsertedList(root, insertedList, block, usedCandidates);
    }
    return insertedList;
}

function replaceDefinitionListCandidate(candidate: HTMLElement, replacementNodes: Node[]): void {
    const wrapper = getLayoutWrapper(candidate);
    if (wrapper) {
        // A fenced div can show the content of a section.
        replaceSectionContent(wrapper, replacementNodes);
    } else if (candidate.parentNode) {
        candidate.replaceWith(...replacementNodes);
    }
}

function getLayoutWrapper(candidate: HTMLElement): HTMLElement | null {
    return [candidate, candidate.parentElement]
        .find(element => element?.classList.contains('el-p')) ?? null;
}
