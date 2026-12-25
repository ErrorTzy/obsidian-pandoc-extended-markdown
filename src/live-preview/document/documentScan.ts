import type { Text } from '@codemirror/state';
import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';

import { createDocumentLines } from '../../shared/blocks/sourceLines';
import { isCustomLabelListsEnabled, isSyntaxFeatureEnabled } from '../../shared/types/settingsTypes';
import { DocumentDivs } from '../../shared/document/documentDivs';
import { DocumentLabels } from '../../shared/document/documentLabels';
import { DocumentExamples } from '../../shared/document/documentExamples';
import { readHashMarkers } from '../../shared/lists/hashListMarkers';
import { createBlockOptions } from '../../shared/blocks/blockOptions';
import { DocumentLines } from './documentLines';

/**
 * What the decorations of a line can depend on. The document is only read once until it changes,
 * although each move of the cursor needs new decorations. Syntax which is turned off is not found.
 *
 * Each model walks through the blocks on its own, and only if the note may have its syntax. Models are
 * also read without the others, and some need the result of another one, or change how blocks are read.
 */
export class DocumentScan {
    private static readonly scans = new WeakMap<Text, { settingsKey: string; scan: DocumentScan }>();

    readonly lines: DocumentLines;
    readonly examples: DocumentExamples;
    readonly labels: DocumentLabels;
    readonly fencedDivs: DocumentDivs;
    /** The markers which items like `#. x` get, by the indexes of their lines. */
    readonly hashMarkers: ReadonlyMap<number, string>;

    private constructor(doc: Text, settings: PandocExtendedMarkdownSettings) {
        const text = doc.toString();
        const lines = text.split('\n');
        const options = createBlockOptions(settings);
        this.examples = DocumentExamples.read(
            isSyntaxFeatureEnabled(settings, 'enableExampleLists') ? text : '', options);
        this.labels = DocumentLabels.read(isCustomLabelListsEnabled(settings) ? text : '', options);
        this.fencedDivs = DocumentDivs.read(lines, settings);
        this.hashMarkers = readHashMarkers(
            isSyntaxFeatureEnabled(settings, 'enableHashAutoNumber') ? createDocumentLines(lines) : [], options);
        this.lines = DocumentLines.read(lines, options, this.labels);
    }

    static of(doc: Text, settings: PandocExtendedMarkdownSettings): DocumentScan {
        const settingsKey = JSON.stringify(settings);
        const known = DocumentScan.scans.get(doc);
        if (known?.settingsKey === settingsKey) {
            return known.scan;
        }
        const scan = new DocumentScan(doc, settings);
        DocumentScan.scans.set(doc, { settingsKey, scan });
        return scan;
    }
}
