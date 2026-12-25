import { MarkdownPostProcessorContext } from 'obsidian';

import { ProcessorConfig } from '../../shared/types/processorConfig';
import type { DocumentCounters } from '../../core/state/pluginStateManager';
import type { FencedDivReference } from '../../shared/types/fencedDivTypes';
import { SectionInfo } from '../../shared/types/obsidian-extended';
import type { RenderedText } from '../../shared/utils/citationReader';
import type { DocumentLabels } from '../../shared/utils/documentLabels';

import type { ExampleNumbering } from '../features/example-lists/exampleNumbering';

export type ReadingModePhase = 'setup' | 'block' | 'inline' | 'cleanup';

export interface ReadingModeContext {
    element: HTMLElement;
    postProcessorContext: MarkdownPostProcessorContext;
    section: HTMLElement | null;
    sectionInfo: SectionInfo | null;
    sourcePath: string;
    fullSource?: string;
    /** The source of an element which shows a note at once, and has no section. */
    shownSource?: string;
    config: ProcessorConfig;
    examples: ExampleNumbering;
    labels: DocumentLabels;
    /** What the ids of fenced divs refer to. */
    divLabels: ReadonlyMap<string, FencedDivReference>;
    counters: DocumentCounters;
    app?: ObsidianAppLike;
    validationLines: string[];
}

export interface ReadingModeProcessor {
    name: string;
    phase: ReadingModePhase;
    priority: number;
    isEnabled?(context: ReadingModeContext): boolean;
    process(context: ReadingModeContext): void;
}

export interface BlockDomProcessor extends ReadingModeProcessor {
    phase: 'block' | 'setup' | 'cleanup';
}

export interface InlineTextMatch {
    start: number;
    end: number;
    type: string;
    data?: Record<string, unknown>;
}

/** The text of a paragraph or another run of inline content. */
export interface InlineTextRun extends RenderedText {
    text: string;
}

/** A text node in a paragraph or another run of inline content. */
export interface InlineTextPiece<T extends Node = Text> {
    node: T;
    text: string;
    /** The same object for all pieces of the run. */
    run: InlineTextRun;
    /** The position in the text of the run. */
    start: number;
}

export interface InlineTextProcessor extends ReadingModeProcessor {
    phase: 'inline';
    findMatches(text: string, piece: InlineTextPiece, context: ReadingModeContext): InlineTextMatch[];
    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node | Node[];
}

export interface ObsidianAppLike {
    vault?: ObsidianVaultLike;
    workspace?: {
        getActiveFile?(): ObsidianFileLike | null;
    };
}

export interface ObsidianVaultLike {
    getAbstractFileByPath(path: string): ObsidianFileLike | null;
    cachedRead(file: ObsidianFileLike): Promise<string>;
}

export interface ObsidianFileLike {
    path: string;
}
