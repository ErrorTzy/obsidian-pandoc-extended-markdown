// External libraries
import { EditorView } from '@codemirror/view';
import { App, Component } from 'obsidian';

// Types
import { CodeRegion } from '../../../shared/types/codeTypes';
import { PandocExtendedMarkdownSettings } from '../../../core/settings';
import { ProcessingContext, ProcessingRange } from '../types';
import { CustomLabelScanResult } from '../../scanners/customLabelScanner';

// Utils
import { PlaceholderContext } from '../../../shared/utils/placeholderProcessor';
import { detectInlineCodeAndMathRegionsInRange } from '../utils/codeDetection';

// Internal modules
import { PluginStateManager } from '../../../core/state/pluginStateManager';
import { primeContextBeforeRange } from './contextPriming';
import { DocumentScan } from './documentScan';
import { getProcessingRange } from './processingRange';
import { resolveOrderedListItemsByLine } from './orderedListContext';

export class ProcessingContextFactory {
    constructor(
        private readonly stateManager: PluginStateManager,
        private readonly app?: App,
        private readonly component?: Component
    ) {}

    create(
        view: EditorView,
        settings: PandocExtendedMarkdownSettings,
        tableLines?: ReadonlySet<number>
    ): ProcessingContext {
        const doc = view.state.doc;
        const docPath = this.getDocumentPath();
        const scan = DocumentScan.of(doc, settings);
        const processingRange = getProcessingRange(view);
        const codeRegions = mergeCodeRegions([
            ...scan.codeBlocks,
            ...this.getRenderCodeRegions(view, processingRange)
        ]);
        const customScanResult = scan.getCustomLabels(this.getPlaceholderContext(docPath));

        if (docPath) {
            const counters = this.stateManager.getDocumentCounters(docPath);
            counters.placeholderContext = customScanResult.placeholderContext;
            // Obsidian renders the content of callouts without telling where it is.
            counters.examples = scan.documentExamples;
        }

        const context = this.buildContext({
            view,
            settings,
            scan,
            processingRange,
            customScanResult,
            tableLines,
            codeRegions
        });
        if (scan.hasPrecedingState) {
            primeContextBeforeRange(context, processingRange.startLine, codeRegions);
        }
        return context;
    }

    private getDocumentPath(): string | null {
        const workspace = this.app?.workspace;
        const activeFile = workspace?.getActiveFile();
        return activeFile?.path || null;
    }

    private getPlaceholderContext(docPath: string | null): PlaceholderContext {
        return docPath
            ? this.stateManager.getDocumentCounters(docPath).placeholderContext
            : new PlaceholderContext();
    }

    private getRenderCodeRegions(
        view: EditorView,
        processingRange: ProcessingRange
    ): CodeRegion[] {
        const doc = view.state.doc;
        return processingRange.renderRanges.flatMap(range => {
            const renderText = doc.sliceString(range.from, range.to);
            return renderText.includes('`') || renderText.includes('$')
                ? detectInlineCodeAndMathRegionsInRange(doc, range.from, range.to)
                : [];
        });
    }

    private buildContext(args: {
        view: EditorView;
        settings: PandocExtendedMarkdownSettings;
        scan: DocumentScan;
        processingRange: ProcessingRange;
        customScanResult: CustomLabelScanResult;
        tableLines?: ReadonlySet<number>;
        codeRegions: CodeRegion[];
    }): ProcessingContext {
        const { examples, fencedDivLabels, invalidLines, lines } = args.scan;
        return {
            document: args.view.state.doc,
            documentLines: lines,
            view: args.view,
            settings: args.settings,
            app: this.app,
            component: this.component,
            processingRange: args.processingRange,
            orderedListItemsByLine: resolveOrderedListItemsByLine(args.scan, args.processingRange),
            exampleLabels: examples.exampleLabels,
            exampleContent: examples.exampleContent,
            exampleLineNumbers: examples.exampleLineNumbers,
            duplicateExampleLabels: examples.duplicateLabels,
            duplicateExampleContent: examples.duplicateLabelContent,
            duplicateExampleLineNumbers: examples.duplicateLineNumbers,
            customLabels: args.customScanResult.customLabels,
            rawToProcessed: args.customScanResult.rawToProcessed,
            duplicateCustomLabels: args.customScanResult.duplicateLabels,
            duplicateCustomLineInfo: args.customScanResult.duplicateLineInfo,
            fencedDivLabels,
            placeholderContext: args.customScanResult.placeholderContext,
            invalidLines,
            tableLines: args.tableLines,
            contentRegions: [],
            structuralDecorations: [],
            inlineDecorations: [],
            hashCounter: { value: 1 },
            definitionState: {
                lastWasItem: false,
                pendingBlankLine: false
            },
            fencedDivStack: [],
            fencedDivTypeCounters: new Map(),
            fencedDivCanOpenAtCurrentLine: true,
            codeRegions: args.codeRegions
        };
    }
}

function mergeCodeRegions(regions: CodeRegion[]): CodeRegion[] {
    if (regions.length <= 1) {
        return regions;
    }

    const sorted = [...regions].sort((left, right) =>
        left.from - right.from || left.to - right.to || left.type.localeCompare(right.type)
    );
    const merged: CodeRegion[] = [];

    for (const region of sorted) {
        const last = merged[merged.length - 1];
        if (last && last.type === region.type && region.from <= last.to) {
            last.to = Math.max(last.to, region.to);
            continue;
        }
        merged.push({ ...region });
    }

    return merged;
}
