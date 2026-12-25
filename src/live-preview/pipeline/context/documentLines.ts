import type {
    PandocBlockContainer,
    PandocBlockKind,
    PandocBlockOptions,
    PandocBlockVisitor,
    PandocContainerLine
} from '../../../shared/tables/blockWalker';
import type { DocumentLabels } from '../../../shared/utils/documentLabels';

import { ListPatterns } from '../../../shared/patterns';
import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines, getRawColumn } from '../../../shared/tables/documentTables';
import { parseTaskCheckboxPrefix } from '../../../shared/utils/listContext';
import { parsePandocListMarker } from '../../../shared/utils/pandocListMarkers';
import { findOpenCodeFence } from '../../openCodeFence';
import { InlineRun } from './inlineRun';

/** An item of a list, whose marker is the first text on its line. */
export interface ListItem {
    /** Items with a `label` are the custom ones of this plugin, like `{::P(#a)}`. */
    kind: 'bullet' | 'ordered' | 'definition' | 'label';
    /** The marker in the source, such as `A.` or `(@a)`. */
    marker: string;
    /** Where the marker starts in the line. */
    markerStart: number;
    /** Where the space behind the marker ends. */
    markerEnd: number;
    /** Where the text of the item starts, after the marker and any checkbox. */
    contentStart: number;
    /** The columns before the text of the item, in which a tab counts as several. */
    contentColumns: number;
    /** The number of lists which the text is in. */
    level: number;
    /** Whether Obsidian also knows the item, and all items around it. */
    isNative: boolean;
    checkbox: TaskCheckbox | null;
}

export interface TaskCheckbox {
    /** Where its bracket starts in the line. */
    start: number;
    character: ' ' | 'x' | 'X';
}

/** What Pandoc reads on a line. */
export interface DocumentLine {
    item?: ListItem;
    /** The item whose text goes on in the line, without a blank line before it. */
    continuedItem?: ListItem;
    /** Whether its text is the term of a definition list. */
    isTerm?: boolean;
    isInDefinition?: boolean;
    isCode?: boolean;
    /** The text of the line which can have inline syntax. Code, tables, and rules have none. */
    inlines?: { start: number; run: InlineRun; runLine: number };
}

type ListState = Pick<ListItem, 'level' | 'isNative'>;

const NO_LIST: ListState = { level: 0, isNative: true };
const NATIVE_MARKER = /^(?:[-+*]|\d+\.)$/;
const NOTHING: DocumentLine = {};
const CODE: DocumentLine = { isCode: true };

/** The lines of a document, which are all read at once, as Pandoc only knows their blocks. */
export class DocumentLines {
    private constructor(
        private readonly byNumber: ReadonlyMap<number, DocumentLine>,
        /** The number of the last line above a code fence which is never closed. */
        private readonly lastNumber: number
    ) {}

    static read(
        lines: string[],
        options: PandocBlockOptions,
        labels: DocumentLabels
    ): DocumentLines {
        const readLines = lines.slice(0, findOpenCodeFence(lines));
        const reader = new LineReader(readLines, labels);
        walkPandocBlocks(createDocumentLines(readLines), options, reader);
        return new DocumentLines(reader.found, readLines.length);
    }

    /** @param number The number of the line, which starts with one */
    get(number: number): DocumentLine {
        return number > this.lastNumber ? CODE : this.byNumber.get(number) ?? NOTHING;
    }
}

class LineReader implements PandocBlockVisitor {
    readonly found = new Map<number, DocumentLine>();
    /** The lists around the blocks of an item. Its quotes and notes are not in there. */
    private readonly lists = new WeakMap<PandocBlockContainer, ListState>();

    constructor(private readonly source: readonly string[], private readonly labels: DocumentLabels) {}

    onListItem(container: PandocBlockContainer, start: number, _end: number, content: PandocBlockContainer): void {
        const text = container.texts[start];
        const marker = parsePandocListMarker(text, false);
        if (!marker) {
            return;
        }
        const markerText = text.slice(marker.markerStart, marker.markerEnd);
        const parent = this.lists.get(container) ?? NO_LIST;
        const list = {
            level: parent.level + 1,
            isNative: parent.isNative && NATIVE_MARKER.test(markerText)
        };
        this.lists.set(content, list);
        this.addItem(container.lines[start], marker.markerStart, { kind: marker.kind, marker: markerText, ...list });
    }

    onInlines(container: PandocBlockContainer, start: number, end: number): void {
        const lines = container.lines.slice(start, end + 1);
        const run = new InlineRun(lines, this.source);
        lines.forEach((containerLine, runLine) => {
            this.addLabel(container, containerLine);
            const line = this.getLine(containerLine);
            const previous = runLine > 0 ? this.getLine(lines[runLine - 1]) : NOTHING;
            line.continuedItem = line.item ? undefined : previous.item ?? previous.continuedItem;
            line.isInDefinition ||= container.inDefinition;
            line.inlines = {
                start: Math.max(this.getColumn(containerLine), line.item?.contentStart ?? 0),
                run,
                runLine
            };
        });
    }

    /** Text around the tags of a block is Markdown too. */
    onHtml(container: PandocBlockContainer, start: number, end: number): void {
        this.onInlines(container, start, end);
    }

    onBlock(container: PandocBlockContainer, start: number, end: number, kind: PandocBlockKind): void {
        if (kind === 'definition') {
            this.getLine(container.lines[start]).isTerm = true;
        } else if (kind === 'code') {
            container.lines.slice(start, end + 1).forEach(line => {
                this.getLine(line).isCode = true;
            });
        }
    }

    /** Pandoc reads items with a label as the lines of a paragraph, which the filter splits. */
    private addLabel(container: PandocBlockContainer, containerLine: PandocContainerLine): void {
        const match = this.labels.getAt(containerLine.line) &&
            ListPatterns.isCustomLabelList(containerLine.text);
        if (match) {
            const [, indent, marker] = match;
            const { level } = this.lists.get(container) ?? NO_LIST;
            this.addItem(containerLine, indent.length, { kind: 'label', marker, level: level + 1, isNative: false });
        }
    }

    private addItem(
        containerLine: PandocContainerLine,
        column: number,
        item: Pick<ListItem, 'kind' | 'marker' | 'level' | 'isNative'>
    ): void {
        const source = this.source[containerLine.line];
        const markerStart = this.getColumn(containerLine, column);
        if (source.slice(0, markerStart).trim() !== '') {
            return;
        }
        const markerEnd = markerStart + item.marker.length;
        const [space] = source.slice(markerEnd).match(/^\s*/) ?? [''];
        const text = source.slice(markerEnd + space.length);
        const task = item.kind === 'bullet' || item.kind === 'ordered' ? parseTaskCheckboxPrefix(space, text) : null;
        const contentOffset = task?.contentOffset ?? space.length;
        this.getLine(containerLine).item = {
            ...item,
            markerStart,
            markerEnd: markerEnd + (task?.checkboxOffset ?? space.length),
            contentStart: markerEnd + contentOffset,
            contentColumns: containerLine.offset + column + item.marker.length + contentOffset,
            checkbox: task && { start: markerEnd + task.checkboxOffset, character: task.sourceCharacter }
        };
    }

    private getLine({ line }: PandocContainerLine): DocumentLine {
        const known = this.found.get(line + 1);
        if (known) {
            return known;
        }
        const created: DocumentLine = {};
        this.found.set(line + 1, created);
        return created;
    }

    /** Get where a column of a container is in the source, whose tabs it has as spaces. */
    private getColumn({ line, offset }: PandocContainerLine, column = 0): number {
        return getRawColumn(this.source[line], offset + column);
    }
}
