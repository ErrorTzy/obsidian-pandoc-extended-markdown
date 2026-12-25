import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PandocBlockContainer, PandocBlockKind } from '../../../shared/tables/blockWalker';
import type { OrderedListMarker } from '../../../shared/utils/pandocOrderedLists';
import type { ExtendedListStyle, ExtendedListType } from './listElement';

import { ListPatterns } from '../../../shared/patterns';
import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { isBlankLine, isFencedDivEnd } from '../../../shared/tables/sourceLines';
import { splitOrderedMarker } from '../../../shared/utils/orderedListMarkers';
import { isNativeOrderedMarker, readOrderedListMarker } from '../../../shared/utils/pandocOrderedLists';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { getDocumentLines, getDocumentListAnalysis } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';

/** An item of a list, with the container which has its content. */
export interface SourceListItem {
    content: PandocBlockContainer;
    /** The lines of the item in the container of the list. */
    start: number;
    end: number;
    /** Tells for each paragraph directly in the item whether it is just text, as in a tight list. */
    plainParagraphs: boolean[];
}

/** Consecutive items of a list which only its source can show. */
export interface SourceList extends ExtendedListStyle {
    items: SourceListItem[];
}

/** What a text is: a note with or without sections, or a part of one. */
export type SourceKind = 'sections' | 'static' | 'part';

interface FoundItem extends SourceListItem {
    marker: OrderedListMarker;
    /** Whether the item is one line of text. */
    isLine: boolean;
    /** Whether its last block is a paragraph which is not just text. */
    endsWithParagraph: boolean;
}

interface FoundList {
    container: PandocBlockContainer;
    items: FoundItem[];
}

const CODE_FENCE = /^ {0,3}(?:`{3}|~{3})/;

/**
 * Finds the ordered lists which Obsidian does not know, and whose text does not tell how they
 * were meant: their items have further blocks, or are apart from each other.
 */
export class ListFinder {
    private readonly lists: FoundList[] = [];
    private readonly lastLists = new Map<PandocBlockContainer, FoundList>();
    private readonly items = new Map<PandocBlockContainer, FoundItem>();

    constructor(private readonly config: ProcessorConfig, private readonly kind: SourceKind) {}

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
    addBlock(container: PandocBlockContainer, start: number, end: number, kind: PandocBlockKind): void {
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

    /** Return the lists which have to be rendered from their source, by their containers. */
    finish(): { container: PandocBlockContainer; list: SourceList }[] {
        return this.lists.flatMap(({ container, items }) => {
            const type = getListType(items[0].marker);
            if (!type || !items.every(({ marker }) => this.isEnabled(marker)) ||
                items.every(({ marker }) => isNativeOrderedMarker(marker))) {
                return [];
            }
            makeLastParagraphPlain(items);
            const { marker: { number, text } } = items[0];
            // The items of a long list should not all be rendered along with one of them.
            const parts = this.kind !== 'part' && container.depth === 0
                ? splitAtBlankLines(container, items)
                : [items];
            parts.filter(part => part.length < items.length && part.every(({ isLine }) => isLine))
                .forEach(part => part.forEach(({ plainParagraphs }) => plainParagraphs.fill(true)));
            return parts
                .filter(part => this.needsSource(container, type, items, part))
                .map(part => ({
                    container,
                    list: {
                        type,
                        start: number + items.indexOf(part[0]),
                        delimiter: splitOrderedMarker(text).delimiter,
                        items: part
                    }
                }));
        });
    }

    private isEnabled(marker: OrderedListMarker): boolean {
        const { text } = marker;
        const { enableExampleLists, enableFancyLists, enableHashAutoNumber } = this.config;
        if (isNativeOrderedMarker(marker)) {
            return true;
        }
        if (text.startsWith('#')) {
            return enableHashAutoNumber !== false;
        }
        return (text.includes('@') ? enableExampleLists : enableFancyLists) !== false;
    }

    /** Whether the text which Obsidian renders for some items of a list is not enough. */
    private needsSource(
        container: PandocBlockContainer,
        type: ExtendedListType,
        items: readonly FoundItem[],
        part: readonly FoundItem[]
    ): boolean {
        // Without sections, the text does not tell which lines are indented too far for a list.
        // Obsidian makes the items around a list loose for reasons which Pandoc does not have.
        const isUnknown = this.kind !== 'sections' || container.inList;
        const continues = part[0] !== items[0] && type !== 'example';
        // Obsidian has the end of a div in the same paragraph.
        const endsDiv = isFencedDivEnd(container.texts[part[part.length - 1].end + 1] ?? '');
        return isUnknown || continues || endsDiv || !part.every(({ isLine }) => isLine) ||
            splitAtBlankLines(container, part).length > 1 ||
            part.some(({ marker }) => marker.group !== items[0].marker.group);
    }
}

/** Find the lines which start with the marker of an ordered list, but are just text to Pandoc. */
export const getTextMarkerLines = createDocumentCache((text: string, config: ProcessorConfig) => {
    const { candidateListLines = [], invalidLines } = getDocumentListAnalysis(text, config);
    const lines = new Set(invalidLines);
    if (mayContainExtendedLists(text)) {
        const documentLines = getDocumentLines(text);
        const itemLines = new Set<number>();
        walkPandocBlocks(createDocumentLines(documentLines), createTableOptions(config), {
            onListItem: (container, start) => void itemLines.add(container.lines[start].line)
        });
        for (const line of candidateListLines) {
            if (!itemLines.has(line)) {
                lines.add(line);
            }
        }
    }
    return lines;
});

/** A quick check of whether a text can have lists which Obsidian does not know. */
export function mayContainExtendedLists(text: string): boolean {
    return /^(?:[ \t>]|[-+*:~][ \t]|\d+[.)][ \t]|\[\^[^\]\s]+\]:)*(?:\((?:@[^\s)]*|#|\d+|[A-Za-z]{1,9})\)|#[.)]|[A-Za-z]{1,9}[.)])(?:\s|$)/m
        .test(text);
}

function getListType({ text, group }: OrderedListMarker): ExtendedListType | null {
    if (ListPatterns.isExampleList(`${text} `)) {
        return 'example';
    }
    if (ListPatterns.isHashList(`${text} `)) {
        return 'hash';
    }
    return text.includes('#') || text.includes('@')
        ? null
        : group.split(':')[0] as ExtendedListType;
}

/** Whether the text before a line is a paragraph, and not just text. */
function endsParagraph({ endsWithBlankLine, texts }: PandocBlockContainer, next: number): boolean {
    return next >= texts.length
        ? endsWithBlankLine
        : isBlankLine(texts[next]) || CODE_FENCE.test(texts[next]) || isFencedDivEnd(texts[next]);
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
