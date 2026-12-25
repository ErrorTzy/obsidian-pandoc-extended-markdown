import type { PandocBlockContainer, PandocBlockOptions, PandocContainerLine } from '../blocks/blockWalker';

import { matchCustomLabelItem } from '../lists/customLabels';

import { getPandocTableContents } from '../rendering/tableRenderer';
import { MAX_CONTAINER_DEPTH, walkPandocBlocks } from '../blocks/blockWalker';
import { createDocumentLines, createFragmentLines } from '../blocks/sourceLines';
import { readInlineChunk } from '../inline/inlineChunks';
import { findNoteReferences, INLINE_NOTE_START } from '../inline/noteReferences';
import { PlaceholderContext } from '../lists/placeholderContext';
import { findFirstIndex, getLineOffsets } from '../inline/textSearch';

/** An item of a custom label list, as in `{::P(#a)} Text`. */
export interface LabelItem {
    /** Index of its line, or of the first line of the table which it is in. */
    line: number;
    /** The label in the source, as in `P(#a)`. */
    rawLabel: string;
    /** The label with the numbers of its placeholders, as in `P1`. */
    label: string;
    /** The text on the line of the marker. */
    content: string;
}

/** Text which Pandoc reads as one run of inline content. */
interface TextRun {
    text: string;
    /** Indices of its lines. The last one also counts for any lines after it. */
    lines: readonly number[];
    /** Only the lines of a paragraph can be items, and not those of a heading or term. */
    isParagraph: boolean;
}

/** The marker of an item, at the start of a line. */
interface LabelMarker {
    start: number;
    rawLabel: string;
    content: string;
}

const LABEL_START = '{::';
const NO_NOTES: ReadonlySet<string> = new Set();

/** The custom labels of a document, whose placeholders are numbered in the order of the items. */
export class DocumentLabels {
    readonly all: readonly LabelItem[];
    /** Knows the numbers of placeholders, and must not be changed anymore. */
    readonly placeholders = new PlaceholderContext();
    private readonly rawLabels: ReadonlySet<string>;
    private readonly byLine: ReadonlyMap<number, LabelItem>;
    private readonly byLabel: ReadonlyMap<string, LabelItem>;

    private constructor(items: readonly Omit<LabelItem, 'label'>[]) {
        this.all = items.map(item => ({
            ...item,
            label: this.placeholders.processLabel(item.rawLabel)
        }));
        this.rawLabels = new Set(items.map(({ rawLabel }) => rawLabel));
        this.byLine = new Map(this.all.map(item => [item.line, item]));
        // The first item with a label comes last, so that it is the one which stays.
        this.byLabel = new Map([...this.all].reverse().map(item => [item.label, item]));
    }

    /** Find the items like `CustomLabelList.lua`, which only have an order in the source. */
    static read(text: string, options: PandocBlockOptions): DocumentLabels {
        return new DocumentLabels(text.includes(LABEL_START)
            ? new LabelReader(options).read(text.split('\n'))
            : []);
    }

    /** Create the labels of items whose source is not known. */
    static ofItems(rawLabels: readonly string[]): DocumentLabels {
        return new DocumentLabels(rawLabels.map((rawLabel, line) => ({ line, rawLabel, content: '' })));
    }

    /** Get the last item which starts on a line, or in the table which starts there. */
    getAt(line: number): LabelItem | null {
        return this.byLine.get(line) ?? null;
    }

    /** Get the item which references with a label refer to. */
    getLabeled(label: string): LabelItem | null {
        return this.byLabel.get(label) ?? null;
    }

    /** Whether an item has exactly this label. */
    isDefined(rawLabel: string): boolean {
        return this.rawLabels.has(rawLabel);
    }

    /** Get what a reference shows, which can also be an expression with known placeholders. */
    getLabel(rawLabel: string): string | null {
        return this.placeholders.getProcessedLabel(rawLabel);
    }
}

class LabelReader {
    private readonly body: TextRun[] = [];
    private readonly notes = new Map<string, TextRun[]>();
    private readonly items: Omit<LabelItem, 'label'>[] = [];

    constructor(private readonly options: PandocBlockOptions) {}

    read(lines: readonly string[]): Omit<LabelItem, 'label'>[] {
        this.collect(createDocumentLines(lines), this.body);
        const noteLabels = new Set(this.notes.keys());
        this.body.forEach(run => this.readRun(run, noteLabels));
        return this.items;
    }

    /** Find all text first, as notes can be defined after their references. */
    private collect(sourceLines: PandocContainerLine[], target: TextRun[]): void {
        let isParagraph = false;
        walkPandocBlocks(sourceLines, this.options, {
            // The last definition of a note replaces earlier ones.
            onNote: ({ label }) => this.notes.set(label, []),
            // Paragraphs are also inline content, which is given right after them.
            onParagraph: () => {
                isParagraph = true;
            },
            onInlines: (container, start, end) => {
                const text = container.texts.slice(start, end + 1).join('\n');
                if (hasItemsOrNotes(text)) {
                    const lines = container.lines.slice(start, end + 1).map(({ line }) => line);
                    this.getTarget(container, target).push({ text, lines, isParagraph });
                }
                isParagraph = false;
            },
            onTable: (container, table) => {
                const { line } = container.lines[table.startLine];
                const runs = this.getTarget(container, target);
                getPandocTableContents(table).forEach(({ source, blocks }) => {
                    if (!hasItemsOrNotes(source)) {
                        return;
                    }
                    if (blocks) {
                        const cellLines = createFragmentLines(source.split('\n'));
                        this.collect(cellLines.map(cellLine => ({ ...cellLine, line })), runs);
                    } else {
                        runs.push({ text: source, lines: [line], isParagraph: true });
                    }
                });
            }
        });
    }

    private getTarget({ note }: PandocBlockContainer, target: TextRun[]): TextRun[] {
        return note ? this.notes.get(note.label) ?? [] : target;
    }

    /** Notes count where they are referred to, and not where they are defined. */
    private readRun(run: TextRun, noteLabels: ReadonlySet<string>, depth = 0): void {
        const { text, lines, isParagraph } = run;
        if (!hasItemsOrNotes(text) || depth > MAX_CONTAINER_DEPTH) {
            return;
        }
        const offsets = getLineOffsets(text);
        const getLine = (offset: number): number =>
            lines[Math.min(findFirstIndex(offsets, offset + 1), lines.length) - 1];
        const parts = [
            ...isParagraph ? findMarkers(text, offsets) : [],
            ...findNoteReferences(text, noteLabels)
        ].sort((left, right) => left.start - right.start);
        let noteEnd = 0;
        for (const part of parts) {
            if (part.start < noteEnd) {
                continue;
            }
            const line = getLine(part.start);
            if ('rawLabel' in part) {
                this.items.push({ line, rawLabel: part.rawLabel, content: part.content });
                continue;
            }
            noteEnd = part.end;
            if (part.label === null) {
                const content = text.slice(part.start + INLINE_NOTE_START.length, part.end - 1);
                this.readRun({ text: content, lines: [line], isParagraph: true }, noteLabels, depth + 1);
            } else {
                this.readNote(part.label);
            }
        }
    }

    /** Read a note once, as all of its references show the same labels. */
    private readNote(label: string): void {
        const runs = this.notes.get(label) ?? [];
        this.notes.set(label, []);
        // Pandoc does not resolve references to notes in other ones.
        runs.forEach(run => this.readRun(run, NO_NOTES));
    }
}

function hasItemsOrNotes(text: string): boolean {
    return text.includes(LABEL_START) || text.includes('[^') || text.includes(INLINE_NOTE_START);
}

/** Find the markers at the start of lines which are not in a formula or code. */
function findMarkers(text: string, offsets: readonly number[]): LabelMarker[] {
    let position = 0;
    return offsets.flatMap((start, index) => {
        const line = text.slice(start, (offsets[index + 1] ?? text.length + 1) - 1);
        const match = matchCustomLabelItem(line);
        if (!match) {
            return [];
        }
        while (position < start) {
            position = readInlineChunk(text, position)?.end ?? position + 1;
        }
        return position > start
            ? []
            : [{ start, rawLabel: match[3], content: line.slice(match[0].length).trim() }];
    });
}
