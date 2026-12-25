import type { PandocBlockContainer } from '../tables/blockWalker';
import type { PandocTable } from '../tables/types';
import type { FencedDivAttributes, FencedDivReference } from '../types/fencedDivTypes';
import type { PandocExtendedMarkdownSettings } from '../types/settingsTypes';
import type { FencedDivTypeCounters } from './fencedDivReferenceMetadata';
import type { TableSettings } from './tableOptions';

import { parseFencedDivOpening } from '../../live-preview/pipeline/structural/fencedDiv/parser';
import { getPandocTableContents } from '../rendering/tableRenderer';
import { walkPandocBlocks } from '../tables/blockWalker';
import { createDocumentLines } from '../tables/documentTables';
import { isBlankLine } from '../tables/sourceLines';
import { isFencedDivExtrasEnabled, isSyntaxFeatureEnabled } from '../types/settingsTypes';
import {
    createFencedDivReferenceFromMetadata,
    createFencedDivReferenceMetadata,
    getFencedDivTitle
} from './fencedDivReferenceMetadata';
import { createTableOptions } from './tableOptions';

/** The settings which decide what divs there are, and what they show. */
export type FencedDivSettings = TableSettings & Pick<PandocExtendedMarkdownSettings, 'enableFencedDivExtras'>;

type TablePosition = Pick<DocumentDiv, 'startLine'> & Partial<Pick<DocumentDiv, 'cell'>>;

/** A fenced div in the source. */
export class DocumentDiv {
    /** Its first line, or that of the table which it is in. */
    readonly startLine: number;
    /** The line of its closing fence, or the last one of the note, quote, or item it is in. */
    endLine: number;
    /** Whether it has a closing fence. */
    isClosed = false;
    /** Its title and number, and what a reference to it shows. */
    readonly reference: FencedDivReference;
    /** How many divs are around it. */
    readonly depth: number;
    /** Which content of the table it is in, in the order of `getPandocTableContents`. */
    readonly cell: number | undefined;
    /** The index of its last line in its container. */
    private lastIndex: number;

    constructor(
        private readonly container: PandocBlockContainer,
        private readonly index: number,
        /** Where the divs in the same container start and end. */
        private readonly fenceIndexes: ReadonlySet<number>,
        readonly attributes: FencedDivAttributes,
        /** Its title in the source, unless titles are turned off. */
        readonly title: string,
        createReference: (startLine: number) => FencedDivReference,
        /** The innermost div around it in the same container. */
        readonly parent: DocumentDiv | null,
        private readonly position?: TablePosition
    ) {
        this.startLine = this.getLine(index);
        this.depth = container.fencedDivDepth;
        this.cell = position?.cell;
        this.lastIndex = getLastIndex(container);
        this.endLine = this.getLine(this.lastIndex);
        this.reference = createReference(this.startLine);
        // Joining the lines of nested divs takes long, and the content of few divs is shown.
        Object.defineProperty(this.reference, 'content', { enumerable: true, get: () => this.content });
    }

    /** The first line with text in it, or its own one. */
    get contentLine(): number {
        for (let index = this.index + 1; index <= this.lastIndex; index++) {
            if (!this.fenceIndexes.has(index) && !isBlankLine(this.container.texts[index])) {
                return this.getLine(index);
            }
        }
        return this.startLine;
    }

    /** Its text without the fences in it. */
    get content(): string {
        return this.container.texts.slice(this.index + 1, this.lastIndex + 1)
            .filter((_, offset) => !this.fenceIndexes.has(this.index + 1 + offset))
            .join('\n')
            .trim();
    }

    close(index: number): void {
        this.lastIndex = index;
        this.endLine = this.getLine(index);
        this.isClosed = true;
    }

    private getLine(index: number): number {
        return this.position?.startLine ?? this.container.lines[index].line;
    }
}

/** What is known of a container while its blocks are read. */
interface ContainerDivs {
    /** Those which are not closed yet, as only their own container can do so. */
    openDivs: DocumentDiv[];
    fenceIndexes: Set<number>;
}

/** The fenced divs of a document, which end with their container like in Pandoc. */
export class DocumentDivs {
    /** All of them, in the order in which they are numbered. */
    readonly all: DocumentDiv[] = [];
    /** Those outside of quotes, lists, footnotes, and tables, in the order of their first lines. */
    readonly divs: DocumentDiv[] = [];
    /** These divs by the lines of their fences. Each line starts a div, or ends one. */
    readonly fences = new Map<number, DocumentDiv>();
    /** Those in quotes, lists, and footnotes by their first lines. */
    readonly contained = new Map<number, DocumentDiv>();
    /** What the ids of divs refer to, which is the first div if several have the same one. */
    readonly labels = new Map<string, FencedDivReference>();
    private readonly counters: FencedDivTypeCounters = new Map();
    private readonly containers = new WeakMap<PandocBlockContainer, ContainerDivs>();
    /** The innermost one of `divs` around each line, if any was asked for. */
    private innermost: Array<DocumentDiv | null> | null = null;
    /** A copy, as others share the lines of the document. */
    private hidden: string[] | null = null;

    private constructor(
        private readonly documentLines: readonly string[],
        private readonly settings: FencedDivSettings
    ) {
        if (isSyntaxFeatureEnabled(settings, 'enableFencedDivs') &&
            documentLines.some(line => line.includes(':::'))) {
            this.read(documentLines);
        }
    }

    /** Find and number the divs, which only have an order in the source. */
    static read(lines: readonly string[], settings: FencedDivSettings): DocumentDivs {
        return new DocumentDivs(lines, settings);
    }

    /** The lines of the note without the fences of contained divs, which are never shown. */
    get shownLines(): readonly string[] {
        return this.hidden ?? this.documentLines;
    }

    /** Get the div which starts on a line, unless it is in a table. */
    getAt(line: number): DocumentDiv | null {
        const div = this.fences.get(line) ?? this.contained.get(line);
        return div?.startLine === line ? div : null;
    }

    /** Get the innermost one of `divs` around a line, which its fences are part of. */
    getInnermost(line: number): DocumentDiv | null {
        this.innermost ??= this.findInnermost();
        return this.innermost[line] ?? null;
    }

    /** Get the divs in the table which starts on a line, in reading order. */
    getInTable(startLine: number): DocumentDiv[] {
        return this.all.filter(div => div.cell !== undefined && div.startLine === startLine);
    }

    private findInnermost(): Array<DocumentDiv | null> {
        let current: DocumentDiv | null = null;
        return this.divs.length === 0 ? [] : this.documentLines.map((_, line) => {
            const div = this.fences.get(line);
            const isClosing = div !== undefined && div === current;
            current = div ?? current;
            const innermost = current;
            if (isClosing) {
                current = div.parent;
            }
            return innermost;
        });
    }

    private read(lines: readonly string[], position?: TablePosition): void {
        walkPandocBlocks(createDocumentLines(lines), createTableOptions(this.settings), {
            onFencedDiv: (container, index, isOpening) => isOpening
                ? this.open(container, index, position)
                : this.close(container, index, position),
            onTable: (container, table) => this.readTable(
                table, position ?? { startLine: container.lines[table.startLine].line })
        });
    }

    /** Only the cells of some tables have blocks, which can also be tables. */
    private readTable(table: PandocTable, { startLine, cell }: TablePosition): void {
        getPandocTableContents(table).forEach(({ source, blocks }, index) => {
            if (blocks && source.includes(':::')) {
                this.read(source.split('\n'), { startLine, cell: cell ?? index });
            }
        });
    }

    private open(container: PandocBlockContainer, index: number, position?: TablePosition): void {
        const attributes = parseFencedDivOpening(container.texts[index], this.settings);
        if (!attributes) {
            return;
        }
        const { fenceIndexes, openDivs } = this.getDivs(container);
        const hasExtras = isFencedDivExtrasEnabled(this.settings);
        const title = hasExtras ? getFencedDivTitle(attributes) : '';
        const metadata = createFencedDivReferenceMetadata(
            title, hasExtras ? attributes.classes : [], this.counters);
        const div = new DocumentDiv(container, index, fenceIndexes, attributes, title, startLine =>
            createFencedDivReferenceFromMetadata(
                attributes.id ?? '', attributes.classes, startLine + 1, '', metadata),
            openDivs[openDivs.length - 1] ?? null, position);
        const { reference, startLine } = div;
        fenceIndexes.add(index);
        openDivs.push(div);
        this.all.push(div);
        if (!position && container.depth > 0) {
            this.contained.set(startLine, div);
            this.hide(startLine);
        } else if (!position) {
            this.divs.push(div);
            this.fences.set(startLine, div);
        }
        if (hasExtras && reference.label && !this.labels.has(reference.label)) {
            this.labels.set(reference.label, reference);
        }
    }

    private close(container: PandocBlockContainer, index: number, position?: TablePosition): void {
        const { fenceIndexes, openDivs } = this.getDivs(container);
        const div = openDivs.pop();
        if (!div) {
            return;
        }
        fenceIndexes.add(index);
        div.close(index);
        if (!position && container.depth > 0) {
            this.hide(div.endLine);
        } else if (!position) {
            this.fences.set(div.endLine, div);
        }
    }

    private hide(line: number): void {
        this.hidden ??= [...this.documentLines];
        this.hidden[line] = '';
    }

    private getDivs(container: PandocBlockContainer): ContainerDivs {
        const divs = this.containers.get(container) ?? { openDivs: [], fenceIndexes: new Set() };
        this.containers.set(container, divs);
        return divs;
    }
}

/** The divs which the labels of a note are of. */
const labelSources = new WeakMap<Map<string, FencedDivReference>, DocumentDivs>();

/** Let the labels of a note be those of its current text. */
export function updateFencedDivLabels(
    labels: Map<string, FencedDivReference>,
    source: DocumentDivs
): void {
    // Others only remove them all at once, for example when the note is closed.
    if (labelSources.get(labels) !== source || labels.size !== source.labels.size) {
        labels.clear();
        source.labels.forEach((reference, label) => labels.set(label, reference));
        labelSources.set(labels, source);
    }
}

function getLastIndex({ depth, lines, texts }: PandocBlockContainer): number {
    let last = lines.length - 1;
    while (depth > 0 && last > 0 && isBlankLine(texts[last])) {
        last--;
    }
    return last;
}
