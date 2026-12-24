import { isFencedDivClosing, parseFencedDivOpening } from '../../../live-preview/pipeline/structural/fencedDiv/parser';
import { ParsedPandocListMarker, parsePandocListMarker } from '../../../shared/utils/pandocListMarkers';

import { getDocumentLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';
import { comparableWords } from './capturedListClosing';

/** A line where the list before a closing can start, and the words before it. */
interface ListStart {
    lineIndex: number;
    wordOffset: number;
    /** Whether the line is not just another item of the list before it. */
    isNewList: boolean;
}

/** The end of a fenced div after some list items, which Obsidian can take for list content. */
export interface ListClosing {
    lineIndex: number;
    marker: string;
    starts: ListStart[];
    /** The words of the source from the first start to the closing. */
    words: string;
    wordSet: ReadonlySet<string>;
}

export interface ListClosings {
    all: ListClosing[];
    byWord: ReadonlyMap<string, readonly ListClosing[]>;
}

export const findListClosings = createDocumentCache((text, config): ListClosings => {
    const all: ListClosing[] = [];
    if (!text.includes(':::')) {
        return { all, byWord: new Map() };
    }
    let region = new ListRegion();
    for (const [lineIndex, line] of getDocumentLines(text).entries()) {
        if (isFencedDivClosing(line)) {
            if (region.starts.length > 0) {
                const words = region.words.join('\n');
                all.push({
                    lineIndex,
                    marker: line.trim(),
                    starts: region.starts,
                    words,
                    wordSet: new Set(words.split('\n'))
                });
            }
            region = new ListRegion();
        } else if (parseFencedDivOpening(line, config)) {
            region = new ListRegion();
        } else {
            region.addLine(line, lineIndex);
        }
    }
    const byWord = new Map<string, ListClosing[]>();
    all.forEach(closing => closing.wordSet.forEach(word => {
        const closings = byWord.get(word);
        if (closings) {
            closings.push(closing);
        } else {
            byWord.set(word, [closing]);
        }
    }));
    return { all, byWord };
});

/** Find the closings after lists which have all words of a rendered one. */
export function findClosingsWithWords(
    { byWord }: ListClosings,
    renderedWords: string
): readonly ListClosing[] {
    const words = Array.from(new Set(renderedWords.split('\n')));
    let rarest: readonly ListClosing[] | null = null;
    for (const word of words) {
        const closings = byWord.get(word) ?? [];
        if (!rarest || closings.length < rarest.length) {
            rarest = closings;
        }
    }
    return rarest?.filter(({ wordSet }) => words.every(word => wordSet.has(word))) ?? [];
}

/** Reads the list items between two fences. */
class ListRegion {
    readonly starts: ListStart[] = [];
    readonly words: string[] = [];
    private wordOffset = 0;
    private isAfterBlank = false;
    private list: { kind: string; indentColumns: number } | null = null;

    addLine(line: string, lineIndex: number): void {
        const marker = parsePandocListMarker(line, true);
        if (marker) {
            const isNewList = this.startsList(line, marker);
            this.starts.push({ lineIndex, wordOffset: this.wordOffset, isNewList });
        } else if (this.isAfterBlank && /^\S/.test(line)) {
            this.list = null;
        }
        this.isAfterBlank = line.trim() === '';
        const words = this.starts.length > 0
            ? comparableWords(marker ? line.slice(marker.markerEnd) : line)
            : '';
        if (words) {
            this.words.push(words);
            this.wordOffset += words.length + 1;
        }
    }

    private startsList(line: string, { indentColumns, markerEnd, markerStart }: ParsedPandocListMarker): boolean {
        const kind = line.slice(markerStart, markerEnd).trim().replace(/[\p{L}\p{N}]+/u, '1');
        if (this.list && (indentColumns > this.list.indentColumns || kind === this.list.kind)) {
            return false;
        }
        this.list = { kind, indentColumns };
        return true;
    }
}
