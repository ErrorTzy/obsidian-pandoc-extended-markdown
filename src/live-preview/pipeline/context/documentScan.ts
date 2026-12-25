// External libraries
import { Text } from '@codemirror/state';

// Types
import { CodeRegion } from '../../../shared/types/codeTypes';
import type { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import type { ResolvedOrderedListItem } from '../../../shared/utils/orderedListMarkers';
import { PandocExtendedMarkdownSettings } from '../../../core/settings';

// Utils
import { isCustomLabelListsEnabled, isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { DocumentLabels } from '../../../shared/utils/documentLabels';
import { DocumentExamples } from '../../../shared/utils/exampleNumbers';
import { readHashMarkers } from '../../../shared/utils/hashListMarkers';
import { ListBlockValidator } from '../../../shared/utils/listBlockValidator';
import { resolveOrderedListItems } from '../../../shared/utils/orderedListMarkers';
import { createTableOptions } from '../../../shared/utils/tableOptions';
import { detectMarkdownCodeBlockRegions } from '../utils/codeDetection';

// Internal modules
import { CustomLabelScanResult, createCustomLabelScanResult } from '../../scanners/customLabelScanner';
import { scanFencedDivs } from '../../scanners/fencedDivScanner';
import { createExampleScanResult, ExampleScanResult } from './exampleLabelScan';

/**
 * What the decorations of a document depend on besides its visible lines. The document is only
 * read once until it changes, although each move of the cursor needs new decorations. Results
 * are shared, so callers must not change them.
 */
export class DocumentScan {
    private static readonly scans = new WeakMap<Text, { settingsKey: string; scan: DocumentScan }>();

    readonly lines: string[];
    readonly codeBlocks: CodeRegion[];
    /** One-based numbers of lines which are no list items although they look like them. */
    readonly invalidLines: Set<number>;
    readonly documentExamples: DocumentExamples;
    readonly examples: ExampleScanResult;
    readonly documentLabels: DocumentLabels;
    readonly customLabels: CustomLabelScanResult;
    readonly fencedDivLabels: Map<string, FencedDivReference>;
    /** The numbers which items like `#. x` get, by the indexes of their lines. */
    readonly hashMarkers: ReadonlyMap<number, string>;
    /** Whether something before a line can change how it is shown. */
    readonly hasPrecedingState: boolean;
    private readonly orderedItems = new Map<string, ResolvedOrderedListItem[]>();

    private constructor(doc: Text, private readonly settings: PandocExtendedMarkdownSettings) {
        const text = doc.toString();
        const hasFencedDivs = text.includes(':::');
        this.lines = text.split('\n');
        this.codeBlocks = text.includes('```') || text.includes('~~~')
            ? detectMarkdownCodeBlockRegions(doc)
            : [];
        this.invalidLines = new Set(Array.from(
            ListBlockValidator.validateListBlocks(this.lines, settings), index => index + 1));
        this.documentExamples = DocumentExamples.read(
            isSyntaxFeatureEnabled(settings, 'enableExampleLists') ? text : '',
            createTableOptions(settings)
        );
        this.examples = createExampleScanResult(this.documentExamples);
        this.documentLabels = DocumentLabels.read(
            isCustomLabelListsEnabled(settings) ? text : '',
            createTableOptions(settings)
        );
        this.customLabels = createCustomLabelScanResult(this.documentLabels);
        this.fencedDivLabels = hasFencedDivs
            ? scanFencedDivs(doc, settings, this.codeBlocks)
            : new Map<string, FencedDivReference>();
        this.hashMarkers = isSyntaxFeatureEnabled(settings, 'enableHashAutoNumber')
            ? readHashMarkers(this.lines, createTableOptions(settings))
            : new Map<number, string>();
        this.hasPrecedingState = hasFencedDivs;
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

    /** Resolve the ordered items among some lines, whose indices are those in the document. */
    getOrderedItems(startIndex: number, endIndex: number): readonly ResolvedOrderedListItem[] {
        const key = `${startIndex}-${endIndex}`;
        let items = this.orderedItems.get(key);
        if (!items) {
            items = resolveOrderedListItems(
                this.lines.slice(startIndex, endIndex + 1), this.settings
            ).map(item => ({
                ...item,
                lineIndex: startIndex + item.lineIndex,
                parentLineIndex: item.parentLineIndex === undefined
                    ? undefined
                    : startIndex + item.parentLineIndex
            }));
            this.orderedItems.set(key, items);
        }
        return items;
    }
}
