import {
    getBlockQuoteContainer,
    getBlockQuoteDepthInRoot,
    getDefinitionListBlockCandidate,
    getDefinitionListCandidates,
    getDirectLayoutChild,
    getRequiredDefinitionBlockTexts,
    getSingleDefinitionList,
    isCombinedLazyDefinition,
    sortCandidatesByDocumentOrder
} from './definitionCandidateMatcher';
import {
    type DefinitionDomSignature,
    getDefinitionBlockSequence,
    getDefinitionDomSignature,
    getDefinitionListSequence,
    normalizeCandidateText
} from './definitionSignature';
import {
    getTextWithLineBreaks,
    matchesRawDefinitionParagraphText
} from './definitionTextMatcher';
import {
    type InactiveDefinitionMarkerPlan,
    createInactiveDefinitionMarkerPlan,
    detachMarkerNodes,
    findParagraphSplitBoundary,
    getColdListReplacementTarget,
    getInlineContentNodes,
    hasNestedListContainer,
    preflightInactiveDefinitionSplit
} from './inactiveLazyDefinitionDom';
import type { DefinitionBlockLists } from './definitionBlockLists';
import type { ElementTexts } from './elementTexts';
import {
    type PandocDefinitionListBlock
} from '../../../shared/utils/definitionListParser';

const LAZY_CONTAINER_DEFINITION_CLASS = 'pem-lazy-container-definition';
const INACTIVE_LAZY_TERM_CLASS = 'pem-inactive-lazy-definition-term';

interface LazyDefinitionRestoration {
    blockKey: string;
    requiredTexts: string[];
    term: HTMLElement;
    trailing: Array<{
        node: HTMLElement;
        parent: Node;
        nextSibling: Node | null;
    }>;
}

const lazyDefinitionRestorations = new WeakMap<HTMLElement, LazyDefinitionRestoration>();
const inactiveLazySplits = new WeakMap<HTMLElement, {
    blockKey: string;
    markerBlocks: HTMLElement[];
}>();

/** Whether candidates have the text of a definition in a lazy container, and not its list yet. */
export function canReplaceLazyContainerDefinition(
    [term, ...trailing]: HTMLElement[],
    signature: DefinitionDomSignature
): boolean {
    return Boolean(term?.parentNode) &&
        (trailing.length > 0 ||
            matchesRawDefinitionParagraphText(getTextWithLineBreaks(term), signature)) &&
        trailing.every(candidate => candidate.parentNode);
}

export function replaceLazyContainerDefinition(
    [term, ...trailing]: HTMLElement[],
    list: HTMLElement,
    block: PandocDefinitionListBlock
): void {
    const restoration: LazyDefinitionRestoration = {
        blockKey: getDefinitionBlockKey(block),
        requiredTexts: getRequiredDefinitionBlockTexts(block),
        term,
        trailing: trailing.map(node => ({
            node,
            parent: node.parentNode as Node,
            nextSibling: node.nextSibling
        }))
    };
    list.classList.add(LAZY_CONTAINER_DEFINITION_CLASS);
    term.replaceWith(list);
    trailing.forEach(candidate => candidate.remove());
    lazyDefinitionRestorations.set(list, restoration);
}

// Reversible handling for markers Pandoc keeps inside lazy container paragraphs.
export function restoreInactiveLazyDefinitions(
    root: HTMLElement,
    sourceText: string,
    inactiveBlocks: readonly PandocDefinitionListBlock[]
): void {
    const lists = root.querySelectorAll<HTMLElement>(`dl.${LAZY_CONTAINER_DEFINITION_CLASS}`);
    if (lists.length === 0) {
        return;
    }
    const normalizedSource = normalizeCandidateText(sourceText);
    const inactiveBlockKeys = new Set(inactiveBlocks.map(getDefinitionBlockKey));
    lists.forEach(list => {
        const restoration = lazyDefinitionRestorations.get(list);
        if (!restoration || !list.parentNode ||
            !inactiveBlockKeys.has(restoration.blockKey) ||
            !restoration.requiredTexts.every(text => normalizedSource.includes(text)) ||
            restoration.trailing.some(({ parent }) =>
                !root.contains(parent) && parent !== root
            )) {
            return;
        }
        list.replaceWith(restoration.term);
        restoration.trailing.forEach(({ node, parent, nextSibling }) => {
            parent.insertBefore(
                node,
                nextSibling?.parentNode === parent ? nextSibling : null
            );
        });
        lazyDefinitionRestorations.delete(list);
    });
}

function getDefinitionBlockKey(block: PandocDefinitionListBlock): string {
    return [
        block.startLine,
        block.endLine,
        ...getDefinitionBlockSequence(block)
    ].join('\u0000');
}

export function normalizeInactiveLazyDefinitions(
    root: HTMLElement,
    blocks: readonly PandocDefinitionListBlock[],
    lists: DefinitionBlockLists,
    usedCandidates: Set<HTMLElement>,
    texts: ElementTexts
): void {
    restoreInactiveLazySplitMarkers(root, blocks);
    const usedParagraphs = new Set<HTMLElement>();
    blocks.forEach(block => {
        let signature = lists.getSignature(block);
        const terms = signature.termTexts.map(normalizeCandidateText);
        const paragraph = texts.findByFirstLine(terms).find(candidate =>
            !usedParagraphs.has(candidate) && candidate.matches('p') &&
            isCombinedLazyDefinition(root, candidate, block, signature));
        if (!paragraph || !splitCombinedLazyDefinitionParagraph(
            root,
            paragraph,
            block,
            signature
        )) {
            let existingList = sortCandidatesByDocumentOrder(
                getDefinitionListCandidates(root, block, signature, texts)
                    .filter(candidate => !usedCandidates.has(candidate))
            )[0];
            if (!existingList) {
                existingList = getSourceOwnedColdDefinitionCandidate(
                    root,
                    block,
                    usedCandidates,
                    texts
                );
            }
            const sourceOwnedList = existingList
                ? getSingleDefinitionList(existingList)
                : null;
            if (sourceOwnedList?.classList.contains(LAZY_CONTAINER_DEFINITION_CLASS) &&
                matchesDefinitionListCardinality(sourceOwnedList, block)) {
                signature = getDefinitionDomSignature([sourceOwnedList], block);
            }
            if (existingList && splitInactiveLazyDefinitionList(
                root,
                existingList,
                block,
                signature
            )) {
                usedCandidates.add(existingList);
            }
            return;
        }
        usedParagraphs.add(paragraph);
        usedCandidates.add(paragraph);
    });
}

function getSourceOwnedColdDefinitionCandidate(
    root: HTMLElement,
    block: PandocDefinitionListBlock,
    usedCandidates: Set<HTMLElement>,
    texts: ElementTexts
): HTMLElement | undefined {
    return sortCandidatesByDocumentOrder(texts.getLists()
        .filter(list =>
            list.classList.contains(LAZY_CONTAINER_DEFINITION_CLASS) &&
            getBlockQuoteDepthInRoot(root, list) === block.termContainerDepth &&
            matchesDefinitionListCardinality(list, block)
        )
        .map(list => getDefinitionListBlockCandidate(list, root))
        .filter(candidate => !usedCandidates.has(candidate)))[0];
}

function matchesDefinitionListCardinality(
    list: HTMLElement,
    block: PandocDefinitionListBlock
): boolean {
    const definitionCounts: number[] = [];
    Array.from(list.children).forEach(({ tagName }) => {
        if (tagName === 'DT') {
            definitionCounts.push(0);
        } else if (tagName === 'DD' && definitionCounts.length > 0) {
            definitionCounts[definitionCounts.length - 1]++;
        }
    });
    return definitionCounts.length === block.items.length && definitionCounts.every(
        (count, index) => count === block.items[index].definitions.length);
}

function splitCombinedLazyDefinitionParagraph(
    root: HTMLElement,
    paragraph: HTMLElement,
    block: PandocDefinitionListBlock,
    signature: DefinitionDomSignature
): boolean {
    const markerContainer = getBlockQuoteContainer(
        root,
        paragraph,
        block.definitionContainerDepth
    );
    const layout = markerContainer
        ? getDirectLayoutChild(markerContainer, paragraph)
        : null;
    if (!markerContainer || !layout ||
        (!layout.matches('blockquote') && !layout.querySelector('blockquote')) ||
        getBlockQuoteDepthInRoot(root, paragraph) !== block.termContainerDepth) {
        return false;
    }

    const nodes = Array.from(paragraph.childNodes);
    const boundary = findParagraphSplitBoundary(nodes, signature);
    if (!boundary || !layout.parentNode) {
        return false;
    }

    const markerNodes = detachMarkerNodes(nodes, boundary);
    if (markerNodes.length === 0) {
        return false;
    }

    const markerParagraph = paragraph.ownerDocument.createElement('p');
    markerParagraph.setAttribute('dir', paragraph.getAttribute('dir') ?? 'auto');
    const markerBlock = block.definitionContainerDepth === 0
        ? paragraph.ownerDocument.createElement('div')
        : markerParagraph;
    if (markerBlock !== markerParagraph) {
        markerBlock.className = 'el-p';
        markerBlock.appendChild(markerParagraph);
    }

    markerNodes.forEach(node => markerParagraph.appendChild(node));
    paragraph.classList.add(INACTIVE_LAZY_TERM_CLASS);
    inactiveLazySplits.set(paragraph, {
        blockKey: getDefinitionBlockKey(block),
        markerBlocks: [markerBlock]
    });
    markerContainer.insertBefore(markerBlock, layout.nextSibling);
    return true;
}

function splitInactiveLazyDefinitionList(
    root: HTMLElement,
    candidate: HTMLElement,
    block: PandocDefinitionListBlock,
    signature: DefinitionDomSignature
): boolean {
    const list = getSingleDefinitionList(candidate);
    const terms = list
        ? Array.from(list.children).filter((child): child is HTMLElement => child.tagName === 'DT')
        : [];
    const definitions = list
        ? Array.from(list.children).filter((child): child is HTMLElement => child.tagName === 'DD')
        : [];
    const sourceDefinitions = block.items[0]?.definitions ?? [];
    const markerContainer = list
        ? getBlockQuoteContainer(root, list, block.definitionContainerDepth)
        : null;
    const layout = list && markerContainer
        ? getDirectLayoutChild(markerContainer, list)
        : null;
    const replacementTarget = list ? getColdListReplacementTarget(list) : null;
    const termNodes = terms.length === 1 ? getInlineContentNodes(terms[0], false) : null;
    if (!list || !replacementTarget?.parentNode || !termNodes ||
        hasNestedListContainer(list, layout) ||
        terms.length !== 1 ||
        definitions.length !== sourceDefinitions.length ||
        signature.termTexts.length !== 1 ||
        getDefinitionListSequence(list).join('\n') !== signature.sequence.join('\n') ||
        !markerContainer || !layout ||
        layout.parentNode !== markerContainer ||
        (!layout.matches('blockquote') && !layout.querySelector('blockquote'))) {
        return false;
    }

    const term = list.ownerDocument.createElement('p');
    term.setAttribute('dir', 'auto');
    const pendingMarkerPlans = definitions.map((definition, index) =>
        createInactiveDefinitionMarkerPlan(
            definition,
            sourceDefinitions[index],
            block.definitionContainerDepth
        )
    );
    if (!pendingMarkerPlans.every(
        (plan): plan is InactiveDefinitionMarkerPlan => plan !== null
    )) {
        return false;
    }
    const markerPlans = pendingMarkerPlans;
    if (!preflightInactiveDefinitionSplit(
        list,
        replacementTarget,
        markerContainer,
        layout,
        termNodes,
        definitions,
        markerPlans
    )) {
        return false;
    }

    termNodes.forEach(node => term.appendChild(node));
    markerPlans.forEach(plan => {
        plan.movableNodes.forEach(node => plan.paragraph.appendChild(node));
    });
    term.classList.add(INACTIVE_LAZY_TERM_CLASS);
    const markerBlocks = markerPlans.map(plan => plan.block);
    inactiveLazySplits.set(term, {
        blockKey: getDefinitionBlockKey(block),
        markerBlocks
    });
    replacementTarget.replaceWith(term);
    let anchor = layout;
    markerBlocks.forEach(marker => {
        markerContainer.insertBefore(marker, anchor.nextSibling);
        anchor = marker;
    });
    return true;
}


function restoreInactiveLazySplitMarkers(
    root: HTMLElement,
    blocks: readonly PandocDefinitionListBlock[]
): void {
    const activeBlocks = new Map(blocks.map(block => [getDefinitionBlockKey(block), block]));
    root.querySelectorAll<HTMLElement>(`.${INACTIVE_LAZY_TERM_CLASS}`)
        .forEach(term => {
            const split = inactiveLazySplits.get(term);
            const block = split ? activeBlocks.get(split.blockKey) : null;
            const markerContainer = block
                ? getBlockQuoteContainer(root, term, block.definitionContainerDepth)
                : null;
            const layout = markerContainer
                ? getDirectLayoutChild(markerContainer, term)
                : null;
            if (!split || !block || !markerContainer || !layout) {
                return;
            }
            if (split.markerBlocks.every((marker, index) =>
                marker.parentNode === markerContainer &&
                marker.previousElementSibling === (index === 0
                    ? layout
                    : split.markerBlocks[index - 1])
            )) {
                return;
            }
            let anchor = layout;
            split.markerBlocks.forEach(marker => {
                markerContainer.insertBefore(marker, anchor.nextSibling);
                anchor = marker;
            });
        });
}
