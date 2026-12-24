import type { FencedDivAttributes, FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { ProcessorConfig } from '../../../shared/types/processorConfig';

import { parseFencedDivOpening } from '../../../live-preview/pipeline/structural/fencedDiv/parser';
import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import {
    FencedDivTypeCounters,
    createFencedDivReferenceFromMetadata,
    createFencedDivReferenceMetadata,
    getFencedDivTitle
} from '../../../shared/utils/fencedDivReferenceMetadata';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { getDocumentLines } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';

/** A fenced div in the source, outside of quotes, lists, and footnotes. */
export interface SourceDiv {
    startLine: number;
    /** The line of its closing fence, or the last one of the note. */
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
    /** In the order of their first lines. */
    divs: readonly SourceDiv[];
    /** The divs by the lines of their fences. Each line starts a div, or ends one. */
    fences: ReadonlyMap<number, SourceDiv>;
    /** What the ids of divs refer to, which is the first div if several have the same one. */
    labels: ReadonlyMap<string, FencedDivReference>;
}

/** Find the fenced divs of a note like Pandoc, which ends open ones with the note. */
export const readSourceDivs = createDocumentCache((
    text: string,
    config: ProcessorConfig
): SourceDivs => {
    const divs: SourceDiv[] = [];
    const fences = new Map<number, SourceDiv>();
    const labels = new Map<string, FencedDivReference>();
    if (config.enableFencedDivs === false || !text.includes(':::')) {
        return { divs, fences, labels };
    }
    const documentLines = getDocumentLines(text);
    const counters: FencedDivTypeCounters = new Map();
    const openDivs: SourceDiv[] = [];
    walkPandocBlocks(createDocumentLines(documentLines), createTableOptions(config), {
        onFencedDiv: (container, index, isOpening) => {
            if (container.depth > 0) {
                return;
            }
            const { line } = container.lines[index];
            const div = isOpening
                ? createSourceDiv(line, openDivs.length, documentLines, config, counters)
                : openDivs.pop();
            if (!div) {
                return;
            }
            fences.set(line, div);
            if (isOpening) {
                openDivs.push(div);
                divs.push(div);
            } else {
                div.endLine = line;
            }
        }
    });
    for (const div of divs) {
        addContent(div, documentLines, fences);
        const { reference } = div;
        if (config.enableFencedDivExtras !== false && reference.label && !labels.has(reference.label)) {
            labels.set(reference.label, reference);
        }
    }
    return { divs, fences, labels };
});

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
    line: number,
    depth: number,
    documentLines: readonly string[],
    config: ProcessorConfig,
    counters: FencedDivTypeCounters
): SourceDiv | null {
    const attributes = parseFencedDivOpening(documentLines[line], config);
    if (!attributes) {
        return null;
    }
    const hasExtras = config.enableFencedDivExtras !== false;
    const title = hasExtras ? getFencedDivTitle(attributes) : '';
    const metadata = createFencedDivReferenceMetadata(
        title, hasExtras ? attributes.classes : [], counters);
    return {
        startLine: line,
        endLine: documentLines.length - 1,
        depth,
        attributes,
        title,
        reference: createFencedDivReferenceFromMetadata(
            attributes.id ?? '', attributes.classes, line + 1, '', metadata)
    };
}

/** Joining the lines of nested divs takes long, and the content of few divs is shown. */
function addContent(
    { reference, startLine, endLine }: SourceDiv,
    documentLines: readonly string[],
    fences: ReadonlyMap<number, SourceDiv>
): void {
    Object.defineProperty(reference, 'content', {
        enumerable: true,
        get: () => documentLines.slice(startLine + 1, endLine + 1)
            .filter((_, index) => !fences.has(startLine + 1 + index))
            .join('\n')
            .trim()
    });
}
