import type { Line, Range } from '@codemirror/state';
import type { Decoration, EditorView } from '@codemirror/view';
import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';
import type { PreviewContext } from '../widgets/ReferenceWidget';
import type { DocumentLine } from '../document/documentLines';
import type { DocumentScan } from '../document/documentScan';

export interface DecorationContext {
    view: EditorView;
    settings: PandocExtendedMarkdownSettings;
    /** What is known about the whole document. */
    scan: DocumentScan;
    preview: PreviewContext;
}

/** Decorates what a line is, such as the marker of an item. Each one only looks at its own syntax. */
export type LineDecorator = (
    line: Line,
    content: DocumentLine,
    context: DecorationContext
) => Range<Decoration>[];

/** Syntax in the text of a line, which is shown differently unless the cursor is in it. */
export interface InlineMatch {
    /** Where it starts in the document. */
    from: number;
    to: number;
    decoration: Decoration;
    /** Whether it only styles the text, so that other matches can be in it. */
    isStyle?: boolean;
    /** Whether it can include code, which otherwise has no syntax. */
    canIncludeCode?: boolean;
}

/**
 * Finds one kind of syntax in the text of a line.
 * @param offset Where the text starts in the document
 */
export type InlineMatcher = (text: string, offset: number, context: DecorationContext) => InlineMatch[];
