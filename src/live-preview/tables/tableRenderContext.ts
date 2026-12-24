import { Text } from '@codemirror/state';
import { App } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../core/settings';
import type { ProcessingContext } from '../../shared/rendering/ContentProcessorRegistry';
import type { FragmentExamples } from '../../shared/rendering/fragmentExamples';
import type { TableRenderContext } from '../../shared/rendering/tableContentRenderer';
import type { PandocBlockOptions } from '../../shared/tables/blockWalker';
import type { DocumentTable, TableDocument } from '../../shared/tables/documentTables';

import { processContent } from '../../shared/rendering/ContentProcessorRegistry';
import { createNoteCounter, getUsedLinkDefinitions } from '../../shared/tables/documentTables';
import { getEnabledTextStyles } from '../../shared/textStyles/textStyles';
import { PlaceholderContext } from '../../shared/utils/placeholderProcessor';
import { DocumentScan } from '../pipeline/context/documentScan';
import { scanCustomLabels } from '../scanners/customLabelScanner';

/** Creates per-table contexts, scanning the document only when a table needs it. */
export class TableRenderContextFactory {
    private references: ProcessingContext | undefined;
    private readonly countPrecedingNotes: (startLine: number) => number;

    constructor(
        private readonly doc: Text,
        lines: readonly string[],
        private readonly document: TableDocument,
        private readonly options: PandocBlockOptions,
        private readonly settings: PandocExtendedMarkdownSettings,
        private readonly app: App | undefined,
        private readonly sourcePath: string
    ) {
        this.countPrecedingNotes = createNoteCounter(lines, document);
    }

    create({ table }: DocumentTable, source: string): TableRenderContext {
        const { noteLabels, linkDefinitions } = this.document;
        const hasNotes = source.includes('[^') || source.includes('^[');
        const transformText = source.includes('@') || source.includes('{::')
            ? this.createReferenceTransform()
            : (text: string): string => text;
        return {
            app: this.app,
            sourcePath: this.sourcePath,
            options: this.options,
            linkDefinitions: getUsedLinkDefinitions(linkDefinitions, source),
            noteLabels,
            precedingNotes: hasNotes ? this.countPrecedingNotes(table.startLine) : 0,
            transformText,
            examples: source.includes('(@') ? this.findExamples(table.startLine) : undefined,
            textStyles: getEnabledTextStyles(this.settings)
        };
    }

    private findExamples(startLine: number): FragmentExamples {
        const { documentExamples: document } = DocumentScan.of(this.doc, this.settings);
        return { document, own: document.getInTable(startLine) };
    }

    private createReferenceTransform(): (text: string) => string {
        this.references ??= this.scanReferences();
        const references = this.references;
        return text => processContent(text, references);
    }

    private scanReferences(): ProcessingContext {
        const { codeBlocks, examples, fencedDivLabels } = DocumentScan.of(this.doc, this.settings);
        const { customLabels, rawToProcessed } =
            scanCustomLabels(this.doc, this.settings, new PlaceholderContext(), codeBlocks);
        return {
            exampleLabels: examples.exampleLabels,
            exampleContent: examples.exampleContent,
            customLabels,
            rawToProcessed,
            fencedDivLabels
        };
    }
}
