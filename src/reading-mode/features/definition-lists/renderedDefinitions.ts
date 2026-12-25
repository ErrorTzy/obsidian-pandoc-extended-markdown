import { CSS_CLASSES } from '../../../core/constants';

import type { PreviewSections } from '../../utils/previewSections';

import { isPrintWrapper } from '../../pipeline/shownSource';
import { getSectionContent, isInEmbed } from '../../utils/sectionContent';
import {
    containsCompleteDefinitionBlockCandidateText,
    getBlockQuoteDepthInRoot,
    getDefinitionListBlockCandidate,
    hasOnlyIgnorableContentBetween
} from './definitionCandidateMatcher';
import { type DefinitionDomSignature, normalizeCandidateText } from './definitionSignature';
import {
    getMarkedText,
    getTextWithLineBreaks,
    matchesCompleteRawDefinitionText,
    matchesDefinitionMarkerText,
    matchesLiteralMarkerTermText,
    matchesRawDefinitionParagraphText
} from './definitionTextMatcher';
import { emptySection } from './emptiedSections';
import { findSourceSections } from './shownDefinitionBlocks';
import type { PandocDefinitionListBlock } from '../../../shared/utils/definitionListParser';

const LIST_SELECTOR = `dl.${CSS_CLASSES.DEFINITION_LIST}`;
const DEFINITION_MARKER = /^[:~•]/;
/** What Obsidian makes of a term, a definition, or an indented block after one. */
const SEPARATE_BLOCK = 'p, pre, ul, ol, blockquote';

/** An element which shows a definition list, or its source text. */
interface RenderedDefinition {
    element: HTMLElement;
    /** What a list replaces, such as the section of the element. */
    candidate: HTMLElement;
    quoteDepth: number;
    isList: boolean;
    /** Normalized for a list, and with line breaks for source text. */
    text: string;
}

/**
 * The definitions which an element shows, in the order of the document. It is only read once
 * for all blocks of a note, because an embed can have thousands of paragraphs, and has to be
 * checked again whenever Obsidian adds some.
 */
export class RenderedDefinitions {
    private readonly definitions: RenderedDefinition[];
    /** How many definitions at the start already belong to a block. */
    private usedCount = 0;
    /** Elements which a list was inserted into, so that their text is another one. */
    private readonly changedElements = new Set<HTMLElement>();

    constructor(
        private readonly root: HTMLElement,
        private readonly preview: PreviewSections | null
    ) {
        // An embedded note has its own definitions, even if they have the same text.
        const hasEmbeds = root.querySelector('.internal-embed') !== null;
        const elements = Array.from(
            root.querySelectorAll<HTMLElement>(`${LIST_SELECTOR}, .el-p, p, li`))
            .filter(element => !hasEmbeds || !isInEmbed(element, root));
        this.definitions = [...root.matches(LIST_SELECTOR) ? [root] : [], ...elements]
            .flatMap(element => this.read(element) ?? []);
    }

    /** Find the elements next to each other which show all of a block. */
    find(
        block: PandocDefinitionListBlock,
        usedCandidates: ReadonlySet<HTMLElement>,
        signature: DefinitionDomSignature
    ): HTMLElement[] {
        const candidates = this.findByText(block, usedCandidates, signature)
            .filter(candidate => this.mayShow(candidate, block));
        if (candidates.length > 0 &&
            containsCompleteDefinitionBlockCandidateText(candidates, signature)) {
            return candidates;
        }
        const separateBlocks = this.findSeparateBlocks(block, usedCandidates, signature);
        if (separateBlocks.length > 0) {
            return separateBlocks;
        }
        // The text can also differ from the source, for example because of another plugin.
        const sections = this.preview ? findSourceSections(block, this.preview) : [];
        return sections.some(section => usedCandidates.has(section)) ? [] : sections;
    }

    /**
     * Find a block whose terms and definitions are elements of their own, as with blank lines
     * between them. Those of an open note are in a quote or a fenced div, as others have sections.
     */
    private findSeparateBlocks(
        block: PandocDefinitionListBlock,
        usedCandidates: ReadonlySet<HTMLElement>,
        signature: DefinitionDomSignature
    ): HTMLElement[] {
        for (const definition of this.definitions.slice(this.usedCount)) {
            const { candidate, isList, quoteDepth, text } = definition;
            if (!isList && candidate.matches('p') && quoteDepth === block.termContainerDepth &&
                mayStartWith(text, signature) && !usedCandidates.has(candidate) &&
                this.isCurrent(definition) && this.mayShow(candidate, block)) {
                const blocks = findBlocksWith(candidate, signature);
                if (blocks.length > 0) {
                    return blocks;
                }
            }
        }
        return [];
    }

    /** Whether an element can come from the lines of a block, and not from others with the same text. */
    private mayShow(element: HTMLElement, { startLine, endLine }: PandocDefinitionListBlock): boolean {
        const position = this.preview?.getSourcePosition(element);
        return !position || (position.lineStart <= endLine && position.lineEnd >= startLine);
    }

    private findByText(
        block: PandocDefinitionListBlock,
        usedCandidates: ReadonlySet<HTMLElement>,
        signature: DefinitionDomSignature
    ): HTMLElement[] {
        const listTexts = [...signature.termTexts, ...signature.definitionTexts]
            .map(normalizeCandidateText);
        const group: HTMLElement[] = [];
        /** Another definition after the group, so that nothing behind it can be next to it. */
        let end: HTMLElement | null = null;
        this.skipUsed(usedCandidates);
        for (let index = this.usedCount; index < this.definitions.length; index++) {
            const definition = this.definitions[index];
            const { candidate, element, isList, quoteDepth, text } = definition;
            const previous = group[group.length - 1];
            if (candidate === previous) {
                continue;
            }
            if (end && !end.contains(element)) {
                break;
            }
            const matches = quoteDepth === block.termContainerDepth &&
                !usedCandidates.has(candidate) && (isList
                    ? listTexts.some(listText => text.includes(listText))
                    : matchesSourceText(text, signature));
            if (!(matches || previous) || !this.isCurrent(definition)) {
                continue;
            }
            if (!matches) {
                end ??= text && !previous.contains(element) ? element : null;
                continue;
            }
            if (previous && !hasOnlyIgnorableContentBetween(previous, candidate)) {
                break;
            }
            group.push(candidate);
        }
        return group;
    }

    /**
     * Remove elements which showed a part of a block, now that a list shows all of it. Returns
     * those which are not all of a section, whose content could be restored.
     */
    remove(candidates: readonly HTMLElement[], list: HTMLElement): HTMLElement[] {
        return candidates.filter(candidate => {
            const section = this.preview?.getSection(candidate);
            if (this.preview && section &&
                (section === candidate || isOnlyContent(candidate, section))) {
                emptySection(section, list, this.preview);
                return false;
            }
            candidate.remove();
            return true;
        });
    }

    /** Take into account that a list replaced some elements. It already belongs to its block. */
    handleInsertion(list: HTMLElement): void {
        const section = this.preview?.getSection(list);
        if (section) {
            this.preview?.markChanged(section);
        }
        for (let element: HTMLElement | null = list; element && element !== this.root;) {
            this.changedElements.add(element);
            element = element.parentElement;
        }
        this.changedElements.add(this.root);
    }

    private skipUsed(usedCandidates: ReadonlySet<HTMLElement>): void {
        while (this.usedCount < this.definitions.length &&
            usedCandidates.has(this.definitions[this.usedCount].candidate)) {
            this.usedCount++;
        }
    }

    private isCurrent({ element }: RenderedDefinition): boolean {
        return !this.changedElements.has(element) && this.root.contains(element);
    }

    private read(element: HTMLElement): RenderedDefinition | null {
        const isList = element.matches(LIST_SELECTOR);
        const content = element.textContent ?? '';
        if (!isList && (!/[:~•]/.test(content) || element.querySelector(LIST_SELECTOR))) {
            return null;
        }
        const text = isList ? normalizeCandidateText(content) : getTextWithLineBreaks(element);
        return !isList && !mayShowSourceText(text) ? null : {
            element,
            candidate: getDefinitionListBlockCandidate(element, this.root),
            quoteDepth: getBlockQuoteDepthInRoot(this.root, element),
            isList,
            text
        };
    }
}

function isOnlyContent(element: HTMLElement, section: HTMLElement): boolean {
    const content = getSectionContent(section);
    return content.length === 1 && content[0] === element;
}

/** Whether a text is the start of a block, or that of its first definition. */
function mayStartWith(text: string, { definitionTexts, termTexts }: DefinitionDomSignature): boolean {
    const marked = getMarkedText(text);
    return marked === null
        ? normalizeCandidateText(text.trimStart().split('\n', 1)[0]) === termTexts[0]
        : (definitionTexts[0] ?? '').startsWith(marked);
}

/** Get the elements next to each other which show a block, of which one is its start. */
function findBlocksWith(definition: HTMLElement, signature: DefinitionDomSignature): HTMLElement[] {
    let term: HTMLElement | null = definition;
    if (DEFINITION_MARKER.test(normalizeCandidateText(definition.textContent ?? ''))) {
        do {
            term = getAdjacentBlock(term, 'previousElementSibling');
        } while (term && (term.textContent ?? '').trim() === '');
    }
    const blocks: HTMLElement[] = [];
    let missingLength = normalizeCandidateText(signature.sequence.join('\n')).length;
    for (let next = term; next?.matches(SEPARATE_BLOCK) && missingLength > 0;
        next = getAdjacentBlock(next, 'nextElementSibling')) {
        blocks.push(next);
        missingLength -= normalizeCandidateText(next.textContent ?? '').length;
    }
    const text = blocks.map(block => block.matches('pre')
        ? block.textContent ?? ''
        : getTextWithLineBreaks(block)).join('\n');
    return matchesCompleteRawDefinitionText(text, signature) ? blocks : [];
}

/** Get the block before or after another one, each of which is in an element of its own in a PDF. */
function getAdjacentBlock(
    block: HTMLElement,
    direction: 'previousElementSibling' | 'nextElementSibling'
): HTMLElement | null {
    const wrapper = block.parentElement;
    const isWrapped = wrapper !== null && isPrintWrapper(wrapper);
    const adjacent = (isWrapped ? wrapper : block)[direction];
    return (adjacent && isPrintWrapper(adjacent) ? adjacent.firstElementChild : adjacent) as HTMLElement | null;
}

/** Whether a text can match any block: with a marker at its start, or after its first line. */
function mayShowSourceText(text: string): boolean {
    const lines = text.split('\n').map(normalizeCandidateText).filter(line => line.length > 0);
    return DEFINITION_MARKER.test(normalizeCandidateText(text)) ||
        (lines.length > 1 && DEFINITION_MARKER.test(normalizeCandidateText(lines[1])));
}

function matchesSourceText(text: string, signature: DefinitionDomSignature): boolean {
    return matchesDefinitionMarkerText(text, signature.definitionTexts) ||
        matchesLiteralMarkerTermText(text, signature.termTexts) ||
        matchesRawDefinitionParagraphText(text, signature);
}
