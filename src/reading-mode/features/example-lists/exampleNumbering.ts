import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { FragmentExamples } from '../../../shared/rendering/fragmentExamples';
import type { ReadingModeContext } from '../../pipeline/types';

import { pluginStateManager } from '../../../core/state/pluginStateManager';

import { DocumentExamples, NumberedExample } from '../../../shared/utils/exampleNumbers';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { createDocumentCache } from '../../utils/documentCache';

/** What is known of a rendered item which looks like an example. */
export interface ExampleItem {
    label: string;
    text: string;
    /** Index of its source line, if that is known. */
    line?: number;
}

/** Tells the numbers of examples in an element, and of references to them. */
export interface ExampleNumbering {
    /** Whether Pandoc also reads an item as an example. */
    isExample(item: ExampleItem): boolean;
    /** Get the number of an item which is about to be shown. */
    takeNumber(item: ExampleItem): number;
    getNumber(label: string): number | undefined;
    getContent(label: string): string | undefined;
}

/** Number the examples of a document, which all of its sections share. */
export const readDocumentExamples = createDocumentCache((text: string, config: ProcessorConfig) =>
    DocumentExamples.read(text, createTableOptions(config)));

/**
 * Numbers examples as in the source. Obsidian renders sections in any order, and only those which
 * have changed, so that examples cannot be counted while they are rendered.
 */
export class SourceNumbering implements ExampleNumbering {
    private readonly document: DocumentExamples;
    private readonly own: readonly NumberedExample[];
    /** Those which have been shown, as others can have the same text. */
    private readonly taken = new Set<NumberedExample>();

    constructor({ document, own }: FragmentExamples) {
        this.document = document;
        this.own = own;
    }

    static ofDocument(document: DocumentExamples): SourceNumbering {
        return new SourceNumbering({ document, own: document.all });
    }

    /** Whether the examples are those of a document, which lines of the document refer to. */
    isOf(document: DocumentExamples): boolean {
        return this.document === document;
    }

    /** Number the examples in a part of the document without counting the others. */
    forPart(own: readonly NumberedExample[] = this.own): SourceNumbering {
        return new SourceNumbering({ document: this.document, own });
    }

    isExample(item: ExampleItem): boolean {
        return this.find(item) !== null;
    }

    takeNumber(item: ExampleItem): number {
        const example = this.find(item);
        if (example) {
            this.taken.add(example);
        }
        return example?.number ?? 0;
    }

    getNumber(label: string): number | undefined {
        return this.document.getLabeled(label)?.number;
    }

    getContent(label: string): string | undefined {
        return this.document.getLabeled(label)?.content || undefined;
    }

    private find({ label, text, line }: ExampleItem): NumberedExample | null {
        if (line !== undefined) {
            return this.document.getAt(line);
        }
        const candidates = this.own.filter(example =>
            example.label === label && !this.taken.has(example));
        const key = getTextKey(text);
        return candidates.find(({ content }) => getTextKey(content) === key) ??
            candidates[0] ?? null;
    }
}

/** Counts examples as they are rendered, for elements whose source is not known. */
export class RenderedNumbering implements ExampleNumbering {
    constructor(private readonly sourcePath: string) {}

    isExample(): boolean {
        return true;
    }

    takeNumber({ label, text }: ExampleItem): number {
        const number = pluginStateManager.incrementExampleCounter(this.sourcePath);
        if (label) {
            pluginStateManager.setLabeledExample(this.sourcePath, label, number, text);
        }
        return number;
    }

    getNumber(label: string): number | undefined {
        return pluginStateManager.getLabeledExampleNumber(this.sourcePath, label);
    }

    getContent(label: string): string | undefined {
        return pluginStateManager.getLabeledExampleContent(this.sourcePath, label);
    }
}

/** Get the parts of a context which tell the numbers of examples. */
export function createExampleContext(
    examples: ExampleNumbering,
    config: ProcessorConfig
): Pick<ReadingModeContext, 'examples' | 'renderContext'> {
    return {
        examples,
        renderContext: {
            strictLineBreaks: config.strictLineBreaks,
            getExampleNumber: label => examples.getNumber(label),
            getExampleContent: label => examples.getContent(label)
        }
    };
}

/** Get what the source of a text and its rendered content have in common. */
function getTextKey(text: string): string {
    return text.replace(/[^\p{L}\p{N}]+/gu, '');
}
