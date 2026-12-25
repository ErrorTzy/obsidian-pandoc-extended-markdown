import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockContainer, PandocBlockKind } from '../../../shared/blocks/blockWalker';
import type { OrderedListMarker } from '../../../shared/lists/pandocOrderedLists';
import type { ExtendedListStyle, ExtendedListType } from './listElement';

import { EXAMPLE_LABEL } from '../../../shared/lists/markerPatterns';
import { endsParagraph, isBlankLine } from '../../../shared/blocks/sourceLines';
import { splitOrderedMarker } from '../../../shared/lists/orderedListMarkers';
import { isNativeOrderedMarker, readOrderedListMarker } from '../../../shared/lists/pandocOrderedLists';

const EXAMPLE_MARKER = new RegExp(String.raw`^\(@(?:${EXAMPLE_LABEL})?\)$`, 'u');
const HASH_MARKER = /^(?:\(#\)|#[.)])$/;

/** An item of a list, with the container which has its content. */
export interface SourceListItem {
    marker: OrderedListMarker;
    content: PandocBlockContainer;
    /** The lines of the item in the container of the list. */
    start: number;
    end: number;
    /** Tells for each paragraph directly in the item whether it is just text, as in a tight list. */
    plainParagraphs: boolean[];
}

/** Consecutive items of a list. */
export interface SourceList extends ExtendedListStyle {
    items: SourceListItem[];
}

interface FoundItem extends SourceListItem {
    /** Whether the item is one line of text. */
    isLine: boolean;
    /** Whether its last block is a paragraph which is not just text. */
    endsWithParagraph: boolean;
}

interface FoundList {
    container: PandocBlockContainer;
    items: FoundItem[];
}

/** Collects the ordered lists which Obsidian does not know from what `walkPandocBlocks()` finds. */
export class ListFinder {
    private readonly lists: FoundList[] = [];
    private readonly lastLists = new Map<PandocBlockContainer, FoundList>();
    private readonly items = new Map<PandocBlockContainer, FoundItem>();

    constructor(
        private readonly config: ProcessorConfig,
        /** Whether the blocks are those of a whole note, whose lists can be long. */
        private readonly isWholeNote: boolean
    ) {}

    addItem(
        container: PandocBlockContainer,
        start: number,
        end: number,
        content: PandocBlockContainer,
        continuesList: boolean
    ): void {
        const marker = readOrderedListMarker(container.texts[start]);
        if (!marker) {
            return;
        }
        const item: FoundItem = {
            content, start, end, marker, plainParagraphs: [], isLine: false, endsWithParagraph: false
        };
        const last = continuesList ? this.lastLists.get(container) : undefined;
        if (last) {
            last.items.push(item);
        } else {
            const list = { container, items: [item] };
            this.lastLists.set(container, list);
            this.lists.push(list);
        }
        this.items.set(content, item);
    }

    /** Take a block into account, which can be one in an item. */
    addBlock(container: PandocBlockContainer, end: number, kind: PandocBlockKind): void {
        const item = this.items.get(container);
        if (!item) {
            return;
        }
        const isParagraph = kind === 'paragraph' && container.openDivCount === 0;
        item.isLine = isParagraph && end === 0;
        if (isParagraph) {
            item.plainParagraphs.push(!endsParagraph(container, end + 1));
        }
        item.endsWithParagraph = isParagraph && endsParagraph(container, end + 1);
    }

    /** Return the lists with their containers. */
    finish(): { container: PandocBlockContainer; list: SourceList }[] {
        return this.lists.flatMap(({ container, items }) => {
            const type = getListType(items[0].marker);
            if (!type || !items.every(({ marker }) => this.isEnabled(marker)) ||
                items.every(({ marker }) => isNativeOrderedMarker(marker))) {
                return [];
            }
            makeLastParagraphPlain(items);
            const { marker: { number, text } } = items[0];
            let start = number;
            // The items of a long list should not all be rendered along with one of them.
            const parts = this.isWholeNote && container.depth === 0
                ? splitAtBlankLines(container, items)
                : [items];
            parts.filter(part => part.length < items.length && part.every(({ isLine }) => isLine))
                .forEach(part => part.forEach(({ plainParagraphs }) => plainParagraphs.fill(true)));
            return parts.map(part => {
                const list = { type, start, delimiter: splitOrderedMarker(text).delimiter, items: part };
                start += part.length;
                return { container, list };
            });
        });
    }

    private isEnabled(marker: OrderedListMarker): boolean {
        const { text } = marker;
        const { enableExampleLists, enableFancyLists, enableHashAutoNumber } = this.config;
        if (isNativeOrderedMarker(marker)) {
            return true;
        }
        if (text.startsWith('#')) {
            return enableHashAutoNumber;
        }
        return text.includes('@') ? enableExampleLists : enableFancyLists;
    }
}

/** A quick check of whether a text can have lists which Obsidian does not know. */
export function mayContainExtendedLists(text: string): boolean {
    return /^(?:[ \t>]|[-+*:~][ \t]|\d+[.)][ \t]|\[\^[^\]\s]+\]:)*(?:\((?:@[^\s)]*|#|\d+|[A-Za-z]{1,9})\)|#[.)]|[A-Za-z]{1,9}[.)])(?:\s|$)/m
        .test(text);
}

function getListType({ text, group }: OrderedListMarker): ExtendedListType | null {
    if (EXAMPLE_MARKER.test(text)) {
        return 'example';
    }
    if (HASH_MARKER.test(text)) {
        return 'hash';
    }
    return text.includes('#') || text.includes('@')
        ? null
        : group.split(':')[0] as ExtendedListType;
}

/** Pandoc ignores a paragraph at the end of a list which has no other one. */
function makeLastParagraphPlain(items: readonly FoundItem[]): void {
    const { endsWithParagraph, plainParagraphs } = items[items.length - 1];
    const count = items.flatMap(item => item.plainParagraphs).filter(isPlain => !isPlain).length;
    if (endsWithParagraph && count === 1) {
        plainParagraphs[plainParagraphs.length - 1] = true;
    }
}

function splitAtBlankLines({ texts }: PandocBlockContainer, items: readonly FoundItem[]): FoundItem[][] {
    const parts: FoundItem[][] = [];
    items.forEach((item, index) => {
        if (index === 0 || isBlankLine(texts[item.start - 1])) {
            parts.push([]);
        }
        parts[parts.length - 1].push(item);
    });
    return parts;
}
