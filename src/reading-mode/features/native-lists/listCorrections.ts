import type { ListBlockAnalysis } from '../../../shared/utils/listBlockValidator';
import type { ProcessorConfig } from '../../../shared/types/processorConfig';
import type { PreviewSections } from '../../utils/previewSections';

import { getDocumentLines, getDocumentListAnalysis } from '../../utils/documentAnalysis';
import { createDocumentCache } from '../../utils/documentCache';
import { findLazyListItems } from './lazyListItems';
import { findLazyQuoteContent } from './lazyQuoteContent';
import { findFootnoteListItems } from './footnoteListItems';
import { findInterruptedParagraphs } from './interruptedParagraphs';
import { findLiteralContinuations } from './literalContinuations';
import { findLiteralItemQuotes } from './literalItemQuotes';
import { ShownListItems } from './shownListItems';

/** The lines of a note, and what Pandoc makes of the lists in them. */
export interface ListDocument {
    lines: string[];
    analysis: ListBlockAnalysis;
    /** Whether a list needs a blank line after a paragraph. */
    isStrict: boolean;
}

/** Lines whose elements are not what Pandoc makes of them. */
export interface ListCorrection {
    startLine: number;
    endLine: number;
    /** Returns null if the elements are not rendered yet, or are correct by now. */
    find(shown: ShownLists): ListChange | null;
}

export interface ListChange {
    /** Markdown which `apply` gets the elements for. */
    source?: string;
    apply(rendered: HTMLElement): void;
}

/** The lists of a preview. */
export class ShownLists {
    readonly items: ShownListItems;

    constructor(readonly preview: PreviewSections) {
        this.items = new ShownListItems(preview);
    }

    /** Get the sections of some lines, or the one with all footnotes if it shows them. */
    getSections(startLine: number, endLine: number): HTMLElement[] {
        const { sections } = this.preview.find(startLine, endLine);
        const isFootnote = this.preview.find(startLine, startLine).sections.length === 0;
        return isFootnote ? [...sections, ...this.items.footnoteSections] : sections;
    }

    /** Whether an element comes from a section with a line, or could do so as part of a footnote. */
    isFromLine(element: HTMLElement, line: number): boolean {
        const position = this.preview.getSourcePosition(element);
        return !position || (line >= position.lineStart && line <= position.lineEnd);
    }
}

/**
 * Find everything in a note which Obsidian shows in another way than Pandoc reads it. Later
 * corrections can rely on what earlier ones have changed.
 */
export const findListCorrections = createDocumentCache((
    text: string,
    config: ProcessorConfig
): ListCorrection[] => {
    const document: ListDocument = {
        lines: getDocumentLines(text),
        analysis: getDocumentListAnalysis(text, config),
        isStrict: !config.enableListsWithoutPrecedingBlankline
    };
    return [
        findLiteralItemQuotes,
        findLazyQuoteContent,
        findLazyListItems,
        findFootnoteListItems,
        findLiteralContinuations,
        findInterruptedParagraphs
    ].flatMap(find => find(document));
});
