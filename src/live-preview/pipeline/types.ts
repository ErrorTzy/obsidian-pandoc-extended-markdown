import { Decoration } from '@codemirror/view';
import { EditorView } from '@codemirror/view';
import { Text, Line } from '@codemirror/state';
import { App, Component } from 'obsidian';
import { PandocExtendedMarkdownSettings } from '../../core/settings';
import { PlaceholderContext } from '../../shared/utils/placeholderProcessor';
import type { DocumentDivs } from '../../shared/utils/documentDivs';
import { FencedDivReference, FencedDivStackItem } from '../../shared/types/fencedDivTypes';
import type { ResolvedOrderedListItem } from '../../shared/utils/orderedListMarkers';

/**
 * Represents a region of content that needs inline processing
 */
type ListStructure = 'hash-list' | 'fancy-list' | 'example-list' | 'custom-label-list' | 'definition' | 'standard-list' | 'fenced-div';

export interface ContentRegion {
    from: number;
    to: number;
    type: 'list-content' | 'definition-content' | 'paragraph' | 'normal' | 'fenced-div-content';
    parentStructure?: ListStructure;
    metadata?: {
        label?: string;
        isDuplicate?: boolean;
        [key: string]: unknown;
    }; // Structure-specific metadata
}

export interface ProcessingRange {
    lineRanges: Array<{
        startLine: number;
        endLine: number;
    }>;
    renderRanges: Array<{
        from: number;
        to: number;
    }>;
    startLine: number;
    endLine: number;
    renderFrom: number;
    renderTo: number;
}

/**
 * Unified context that flows through the entire processing pipeline
 */
export interface ProcessingContext {
    // Document-level data
    document: Text;
    documentLines?: string[];
    view: EditorView;
    settings: PandocExtendedMarkdownSettings;
    app?: App;
    component?: Component;
    processingRange?: ProcessingRange;
    orderedListItemsByLine?: Map<number, ResolvedOrderedListItem>;
    
    // Scanned data (pre-computed)
    exampleLabels: Map<string, number>;
    exampleContent: Map<string, string>;
    exampleLineNumbers: Map<number, number>;
    duplicateExampleLabels: Map<string, number>;
    duplicateExampleContent: Map<string, string>;
    duplicateExampleLineNumbers?: Set<number>;
    customLabels: Map<string, string>;
    rawToProcessed: Map<string, string>;
    duplicateCustomLabels: Set<string>;
    duplicateCustomLineInfo?: Map<string, { firstLine: number; firstContent: string }>;
    /** The divs of the document, which have numbers. */
    fencedDivs?: DocumentDivs;
    fencedDivLabels?: Map<string, FencedDivReference>;
    placeholderContext: PlaceholderContext;
    invalidLines: Set<number>;
    /** One-based lines of tables which the table extension renders. */
    tableLines?: ReadonlySet<number>;
    
    // Processing metadata
    contentRegions: ContentRegion[];
    structuralDecorations: Array<{from: number, to: number, decoration: Decoration}>;
    inlineDecorations: Array<{from: number, to: number, decoration: Decoration}>;
    
    // State tracking
    /** The numbers of items like `#. x`, by the indexes of their lines. */
    hashMarkers: ReadonlyMap<number, string>;
    definitionState: {
        lastWasItem: boolean;
        pendingBlankLine: boolean;
    };
    listContext?: {
        isInList: boolean;
        contentStartColumn: number;
        listLevel: number;
        parentStructure?: ListStructure;
    };
    fencedDivStack?: FencedDivStackItem[];
    fencedDivCanOpenAtCurrentLine?: boolean;
    fencedDivBoundaryLine?: number;
    
    // Code regions to skip
    codeRegions?: Array<{from: number, to: number, type: string}>;
}

/**
 * Result from structural processing
 */
export interface StructuralResult {
    decorations: Array<{from: number, to: number, decoration: Decoration}>;
    contentRegion?: ContentRegion;
    skipFurtherProcessing?: boolean;
}

/**
 * Interface for processors that handle block-level structures
 */
export interface StructuralProcessor {
    name: string;
    priority: number; // Lower numbers process first
    /** Whether the processor also styles the source lines of rendered tables. */
    decoratesTableLines?: boolean;
    
    canProcess(line: Line, context: ProcessingContext): boolean;
    process(line: Line, context: ProcessingContext): StructuralResult;
}

/**
 * Represents a match found by an inline processor
 */
export interface InlineMatch {
    from: number; // Relative to region start
    to: number;
    type: string;
    /** Whether the match only styles the text, so that other matches can be in it. */
    isStyle?: boolean;
    /** Whether the match can include code, which is not rendered otherwise. */
    canIncludeCode?: boolean;
    data: {
        text?: string;
        label?: string;
        number?: number;
        content?: string;
        [key: string]: unknown;
    };
}

/**
 * Interface for processors that handle inline content
 */
export interface InlineProcessor {
    name: string;
    priority: number; // Lower numbers process first
    supportedRegions: Set<string>; // Which content types to process
    
    findMatches(text: string, region: ContentRegion, context: ProcessingContext): InlineMatch[];
    createDecoration(match: InlineMatch, context: ProcessingContext): Decoration;
}
