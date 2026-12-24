import type { FencedDivAttributes, FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { ProcessorConfig } from '../../../shared/types/processorConfig';

import { parseFencedDivOpening } from '../../../live-preview/pipeline/structural/fencedDiv/parser';
import { PandocBlockContainer, walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { isBlankLine } from '../../../shared/tables/sourceLines';
import {
    FencedDivTypeCounters,
    createFencedDivReferenceFromMetadata,
    createFencedDivReferenceMetadata,
    getFencedDivTitle
} from '../../../shared/utils/fencedDivReferenceMetadata';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { getDocumentLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';

/** A fenced div in the source. */
export interface SourceDiv {
    startLine: number;
    /** The line of its closing fence, or the last one of the note, quote, or item it is in. */
    endLine: number;
    /** How many divs are around it. */
    depth: number;
    attributes: FencedDivAttributes;
    /** Its title in the source, unless titles are turned off. */
    title: string;
    /** Its title and number, and what a reference to it shows. */
    reference: FencedDivReference;
}

export interface SourceDivs {
    /** Those outside of quotes, lists, and footnotes, in the order of their first lines. */
    divs: readonly SourceDiv[];
    /** These divs by the lines of their fences. Each line starts a div, or ends one. */
    fences: ReadonlyMap<number, SourceDiv>;
    /** All others by their first lines. */
    contained: ReadonlyMap<number, SourceDiv>;
    /** The lines of the note without the fences of those, which are never shown. */
    shownLines: readonly string[];
    /** What the ids of divs refer to, which is the first div if several have the same one. */
    labels: ReadonlyMap<string, FencedDivReference>;
}

/** Find the fenced divs of a note like Pandoc, which ends open ones with their container. */
export const readSourceDivs = createDocumentCache((
    text: string,
    config: ProcessorConfig
): SourceDivs => {
    const documentLines = getDocumentLines(text);
    const reader = new DivReader(documentLines, config);
    if (config.enableFencedDivs !== false && text.includes(':::')) {
        walkPandocBlocks(createDocumentLines(documentLines), createTableOptions(config), {
            onFencedDiv: (container, index, isOpening) => isOpening
                ? reader.open(container, index)
                : reader.close(container, index)
        });
    }
    return reader;
});

/** What is known of a container while its blocks are read. */
interface ContainerDivs {
    /** Those which are not closed yet, as only their own container can do so. */
    openDivs: SourceDiv[];
    fenceIndexes: Set<number>;
}

class DivReader implements SourceDivs {
    readonly divs: SourceDiv[] = [];
    readonly fences = new Map<number, SourceDiv>();
    readonly contained = new Map<number, SourceDiv>();
    readonly labels = new Map<string, FencedDivReference>();
    private readonly counters: FencedDivTypeCounters = new Map();
    private readonly containers = new WeakMap<PandocBlockContainer, ContainerDivs>();

    /** A copy, as others share the lines of the document. */
    private hidden: string[] | null = null;

    constructor(
        private readonly documentLines: readonly string[],
        private readonly config: ProcessorConfig
    ) {}

    get shownLines(): readonly string[] {
        return this.hidden ?? this.documentLines;
    }

    open(container: PandocBlockContainer, index: number): void {
        const { fenceIndexes, openDivs } = this.getDivs(container);
        const div = createSourceDiv(container, index, fenceIndexes, this.config, this.counters);
        if (!div) {
            return;
        }
        const { reference, startLine } = div;
        fenceIndexes.add(index);
        openDivs.push(div);
        if (container.depth > 0) {
            this.contained.set(startLine, div);
            this.hide(startLine);
        } else {
            this.divs.push(div);
            this.fences.set(startLine, div);
        }
        if (this.config.enableFencedDivExtras !== false && reference.label && !this.labels.has(reference.label)) {
            this.labels.set(reference.label, reference);
        }
    }

    close(container: PandocBlockContainer, index: number): void {
        const { fenceIndexes, openDivs } = this.getDivs(container);
        const div = openDivs.pop();
        if (!div) {
            return;
        }
        fenceIndexes.add(index);
        div.endLine = container.lines[index].line;
        if (container.depth > 0) {
            this.hide(div.endLine);
        } else {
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
const labelSources = new WeakMap<Map<string, FencedDivReference>, SourceDivs>();

/** Let the labels of a note be those of its current text. */
export function updateFencedDivLabels(
    labels: Map<string, FencedDivReference>,
    source: SourceDivs
): void {
    // Others only remove them all at once, for example when the note is closed.
    if (labelSources.get(labels) !== source || labels.size !== source.labels.size) {
        labels.clear();
        source.labels.forEach((reference, label) => labels.set(label, reference));
        labelSources.set(labels, source);
    }
}

function createSourceDiv(
    container: PandocBlockContainer,
    index: number,
    fenceIndexes: ReadonlySet<number>,
    config: ProcessorConfig,
    counters: FencedDivTypeCounters
): SourceDiv | null {
    const attributes = parseFencedDivOpening(container.texts[index], config);
    if (!attributes) {
        return null;
    }
    const { line: startLine } = container.lines[index];
    const hasExtras = config.enableFencedDivExtras !== false;
    const title = hasExtras ? getFencedDivTitle(attributes) : '';
    const metadata = createFencedDivReferenceMetadata(
        title, hasExtras ? attributes.classes : [], counters);
    const div: SourceDiv = {
        startLine,
        endLine: getLastLine(container),
        depth: container.fencedDivDepth,
        attributes,
        title,
        reference: createFencedDivReferenceFromMetadata(
            attributes.id ?? '', attributes.classes, startLine + 1, '', metadata)
    };
    // Joining the lines of nested divs takes long, and the content of few divs is shown.
    Object.defineProperty(div.reference, 'content', {
        enumerable: true,
        get: () => container.texts.slice(index + 1, index + 1 + div.endLine - startLine)
            .filter((_, line) => !fenceIndexes.has(index + 1 + line))
            .join('\n')
            .trim()
    });
    return div;
}

function getLastLine({ depth, lines, texts }: PandocBlockContainer): number {
    let last = lines.length - 1;
    while (depth > 0 && isBlankLine(texts[last])) {
        last--;
    }
    return lines[last].line;
}
