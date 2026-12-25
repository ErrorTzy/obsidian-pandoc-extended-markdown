import { Text } from '@codemirror/state';
import { App } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';
import type { FragmentExamples } from '../../shared/rendering/fragmentExamples';
import type { ReferenceContext } from '../../shared/rendering/references';
import type { TableRenderContext } from '../../shared/rendering/tableContentRenderer';
import type { PandocBlockOptions } from '../../shared/blocks/blockWalker';
import type { DocumentTable, TableDocument } from '../../shared/document/documentTables';

import { replaceReferences } from '../../shared/rendering/references';
import { mayContainExamples } from '../../shared/document/documentExamples';
import { createNoteCounter, getUsedLinkDefinitions } from '../../shared/document/documentTables';
import { getEnabledTextStyles } from '../../shared/textStyles/textStyles';
import { DocumentScan } from '../document/documentScan';

/**
 * Identify what a source is rendered as, so that only what has changed is rendered again.
 * Every property of the context which affects that has to be in here.
 */
export function getRenderKey(source: string, context: TableRenderContext): string {
    const {
        divs, examples, linkDefinitions, noteLabels, options, precedingNotes, sourcePath, textStyles, transformText
    } = context;
    return JSON.stringify([
        transformText(source),
        textStyles,
        options,
        linkDefinitions,
        Array.from(noteLabels).filter(label => source.includes(`[^${label}]`)),
        precedingNotes,
        sourcePath,
        examples?.own.map(({ number }) => number),
        divs?.map(({ reference }) => reference.blockTitleText)
    ]);
}

/** Creates per-table contexts, scanning the document only when a table needs it. */
export class TableRenderContextFactory {
    private references: ReferenceContext | undefined;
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

    create({ startLine }: DocumentTable, source: string): TableRenderContext {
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
            precedingNotes: hasNotes ? this.countPrecedingNotes(startLine) : 0,
            transformText,
            examples: mayContainExamples(source) ? this.findExamples(startLine) : undefined,
            divs: source.includes(':::')
                ? DocumentScan.of(this.doc, this.settings).fencedDivs.getInTable(startLine)
                : undefined,
            textStyles: getEnabledTextStyles(this.settings)
        };
    }

    private findExamples(startLine: number): FragmentExamples {
        const { examples: document } = DocumentScan.of(this.doc, this.settings);
        return { document, own: document.getInTable(startLine) };
    }

    private createReferenceTransform(): (text: string) => string {
        this.references ??= this.scanReferences();
        const references = this.references;
        return text => replaceReferences(text, references);
    }

    private scanReferences(): ReferenceContext {
        const { examples, labels, fencedDivs } = DocumentScan.of(this.doc, this.settings);
        return {
            getExampleNumber: label => examples.getLabeled(label)?.number,
            getCustomLabel: rawLabel => labels.getLabel(rawLabel),
            getDivReference: id => fencedDivs.labels.get(id)?.referenceText
        };
    }
}
