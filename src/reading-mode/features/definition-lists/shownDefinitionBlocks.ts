import type { FoundSections, PreviewSections } from '../../utils/previewSections';

import { getSectionContent, isInEmbed, querySectionContent } from '../../utils/sectionContent';
import { emptySection, getListOfSection, restoreSection } from './emptiedSections';
import type { PandocDefinitionListBlock } from '../../../shared/utils/definitionListParser';

type DefinitionBlocks = readonly Readonly<PandocDefinitionListBlock>[];

interface InsertedList {
    blockKey: string;
    /** What the list was inserted for, if it can be put back. */
    original: Node[];
}

/** The keys of all blocks and items of a note, also by the lines which they start in. */
interface KnownBlockKeys {
    all: ReadonlySet<string>;
    byLine: ReadonlyMap<number, readonly string[]>;
}

const insertedLists = new WeakMap<Element, InsertedList>();
const itemBlocks = new WeakMap<PandocDefinitionListBlock, PandocDefinitionListBlock[]>();
const blockKeys = new WeakMap<PandocDefinitionListBlock, string>();
const knownBlockKeys = new WeakMap<DefinitionBlocks, KnownBlockKeys>();

/** Remember which block a list was made of, as its section can only have a part of the block. */
export function rememberInsertedList(
    list: HTMLElement,
    block: PandocDefinitionListBlock,
    original: Node[] = insertedLists.get(list)?.original ?? []
): void {
    insertedLists.set(list, { blockKey: getBlockKey(block), original });
}

/**
 * Select what can be replaced in a note of which Obsidian only has the sections near the
 * visible part in the document. A list with several sections is shown as a whole if it has all
 * of them. Otherwise, each of its items is shown as a list.
 */
export function selectShownBlocks(
    blocks: DefinitionBlocks,
    inFootnotes: ReadonlySet<PandocDefinitionListBlock>,
    preview: PreviewSections,
    usedCandidates: Set<HTMLElement>
): PandocDefinitionListBlock[] {
    const claim = (section: HTMLElement): void => {
        usedCandidates.add(section);
        querySectionContent(section, '.el-p, p, li, dl')
            .forEach(candidate => usedCandidates.add(candidate));
    };
    const knownKeys = getKnownBlockKeys(blocks);
    preview.shownSections.forEach(section => restoreOutdatedLists(section, knownKeys, preview));
    const positions = blocks.map(block =>
        inFootnotes.has(block) ? null : findPosition(block, preview));
    const lists = new Map(positions.flatMap(position => position?.replaced
        .map((section): [HTMLElement, HTMLElement | null] => [section, position.list]) ?? []));
    preview.shownSections.forEach(section => {
        const list = lists.get(section);
        if (list) {
            emptySection(section, list, preview);
        } else {
            restoreSection(section, preview);
        }
    });

    return blocks.flatMap((block, index) => {
        const position = positions[index];
        if (!position) {
            return [block];
        }
        const { elements, list, sections } = position;
        if (list) {
            claim(preview.getSection(list) ?? list);
            return [];
        }
        if (elements.length > 0 && elements.length === sections.length) {
            return [block];
        }
        return elements.length === 0 ? [] : getItemBlocks(block).filter(item => {
            const shown = preview.find(item.startLine, item.endLine);
            if (shown.elements.length > 0 && shown.elements.length === shown.sections.length) {
                return true;
            }
            // Another block with the same text must not take these for its own.
            shown.elements.forEach(claim);
            return false;
        });
    });
}

interface BlockPosition extends FoundSections {
    /** The list which shows the whole block, if that has several sections. */
    list: HTMLElement | null;
    /** The sections in the document whose content is shown by that list, but in another one. */
    replaced: HTMLElement[];
}

function findPosition(
    block: PandocDefinitionListBlock,
    preview: PreviewSections
): BlockPosition {
    const { startLine, endLine } = block;
    const { sections, elements } = preview.find(startLine, endLine);
    const list = sections.length > 1 ? findListOfBlock(sections, block, preview) : null;
    const listSection = list && preview.getSection(list);
    const replaced = list ? elements.filter(element => element !== listSection &&
        preview.isWithin(element, startLine, endLine)) : [];
    return { sections, elements, list, replaced };
}

/** Find the list of a block, which another feature can have moved into a fenced div. */
function findListOfBlock(
    sections: HTMLElement[],
    block: PandocDefinitionListBlock,
    preview: PreviewSections
): HTMLElement | null {
    const isOfBlock = (list: HTMLElement): boolean =>
        insertedLists.get(list)?.blockKey === getBlockKey(block);
    return sections.flatMap(section => querySectionContent(section, 'dl')).find(isOfBlock) ??
        sections.flatMap(section => getListOfSection(section) ?? [])
            .find(list => isOfBlock(list) && preview.getSection(list) !== null) ?? null;
}

/**
 * Find the sections which only have the source of a block, whatever Obsidian or another plugin
 * made of its text. Returns none if the block is in other blocks, or is shown by a list already.
 */
export function findSourceSections(
    block: PandocDefinitionListBlock,
    preview: PreviewSections
): HTMLElement[] {
    const { startLine, endLine, termContainerDepth } = block;
    // The section with all footnotes has the position of the last line.
    const sections = preview.find(startLine, endLine).sections
        .filter(section => !section.matches('.el-section'));
    const isSource = (section: HTMLElement): boolean => section.parentElement !== null &&
        preview.isWithin(section, startLine, endLine) && getSectionContent(section).length > 0;
    // The first section has a term. The others can also be blocks in a definition.
    return termContainerDepth === 0 && sections[0]?.matches('.el-p') && sections.every(isSource) &&
        !findListOfBlock(sections, block, preview) ? sections : [];
}

/**
 * Put back what a list was inserted for if the note does not have its block there anymore. The
 * section stays the same if only another one with a part of the block was changed.
 */
function restoreOutdatedLists(
    section: HTMLElement,
    knownKeys: KnownBlockKeys,
    preview: PreviewSections
): void {
    querySectionContent(section, 'dl').forEach(list => {
        const inserted = insertedLists.get(list);
        // An embedded note has its own lists.
        if (inserted?.original.length && !isInEmbed(list, section) &&
            !isKnownAt(list, inserted.blockKey, knownKeys, preview)) {
            list.replaceWith(...inserted.original);
            preview.markChanged(section);
        }
    });
}

function isKnownAt(
    list: HTMLElement,
    blockKey: string,
    { all, byLine }: KnownBlockKeys,
    preview: PreviewSections
): boolean {
    const position = preview.getSourcePosition(list);
    if (!position) {
        return all.has(blockKey);
    }
    for (let line = position.lineStart; line <= position.lineEnd; line++) {
        if (byLine.get(line)?.includes(blockKey)) {
            return true;
        }
    }
    return false;
}

function getItemBlocks(block: PandocDefinitionListBlock): PandocDefinitionListBlock[] {
    let blocks = itemBlocks.get(block);
    if (!blocks) {
        blocks = block.items.length < 2 ? [block] : block.items.map((item, index) => ({
            ...block,
            startLine: item.startLine,
            endLine: (block.items[index + 1]?.startLine ?? block.endLine + 1) - 1,
            termTexts: [item.term],
            definitionTexts: item.definitions.map(({ plainText }) => plainText),
            items: [item]
        }));
        itemBlocks.set(block, blocks);
    }
    return blocks;
}

function getKnownBlockKeys(blocks: DefinitionBlocks): KnownBlockKeys {
    let keys = knownBlockKeys.get(blocks);
    if (!keys) {
        const byLine = new Map<number, string[]>();
        for (const block of blocks.flatMap(block => [block, ...getItemBlocks(block)])) {
            const key = getBlockKey(block);
            byLine.set(block.startLine, [...byLine.get(block.startLine) ?? [], key]);
        }
        keys = { all: new Set(Array.from(byLine.values()).flat()), byLine };
        knownBlockKeys.set(blocks, keys);
    }
    return keys;
}

/** Identify a block by its content only, as other changes of a note can move it. */
function getBlockKey(block: PandocDefinitionListBlock): string {
    let key = blockKeys.get(block);
    if (key === undefined) {
        key = JSON.stringify(block.items.map(({ term, definitions }) =>
            [term, definitions.map(({ lines }) => lines)]));
        blockKeys.set(block, key);
    }
    return key;
}
