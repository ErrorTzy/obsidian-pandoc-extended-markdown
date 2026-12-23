import { Text } from '@codemirror/state';
import { App } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../core/settings';
import type { ProcessingContext } from '../../shared/rendering/ContentProcessorRegistry';
import type { TableRenderContext } from '../../shared/rendering/tableContentRenderer';
import type { PandocBlockOptions } from '../../shared/tables/blockWalker';
import type { DocumentTable, TableDocument } from '../../shared/tables/documentTables';

import { processContent } from '../../shared/rendering/ContentProcessorRegistry';
import { getUsedLinkDefinitions } from '../../shared/tables/documentTables';
import { countNoteReferences } from '../../shared/tables/noteReferences';
import { PlaceholderContext } from '../../shared/utils/placeholderProcessor';
import { scanExampleLabelsFromDoc } from '../pipeline/context/exampleLabelScan';
import { detectMarkdownCodeBlockRegions } from '../pipeline/utils/codeDetection';
import { scanCustomLabels } from '../scanners/customLabelScanner';
import { scanFencedDivs } from '../scanners/fencedDivScanner';

/** Creates per-table contexts, scanning the document only when a table needs it. */
export class TableRenderContextFactory {
    private references: ProcessingContext | undefined;

    constructor(
        private readonly doc: Text,
        private readonly lines: readonly string[],
        private readonly document: TableDocument,
        private readonly options: PandocBlockOptions,
        private readonly settings: PandocExtendedMarkdownSettings,
        private readonly app: App | undefined,
        private readonly sourcePath: string
    ) {}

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
            precedingNotes: hasNotes
                ? countNoteReferences(this.lines.slice(0, table.startLine).join('\n'), noteLabels)
                : 0,
            transformText
        };
    }

    private createReferenceTransform(): (text: string) => string {
        this.references ??= this.scanReferences();
        const references = this.references;
        return text => processContent(text, references);
    }

    private scanReferences(): ProcessingContext {
        const codeRegions = detectMarkdownCodeBlockRegions(this.doc);
        const { exampleLabels, exampleContent } =
            scanExampleLabelsFromDoc(this.doc, this.settings, codeRegions);
        const { customLabels, rawToProcessed } =
            scanCustomLabels(this.doc, this.settings, new PlaceholderContext(), codeRegions);
        return {
            exampleLabels,
            exampleContent,
            customLabels,
            rawToProcessed,
            fencedDivLabels: scanFencedDivs(this.doc, this.settings, codeRegions)
        };
    }
}
