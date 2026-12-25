import type { Line, Range } from '@codemirror/state';
import type { Decoration, DecorationSet, EditorView } from '@codemirror/view';
import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';
import type { PreviewContext } from '../widgets/ReferenceWidget';
import type { DocumentLine } from '../document/documentLines';
import type { DecorationContext, InlineMatch } from './types';

import { RangeSet } from '@codemirror/state';
import { DocumentScan } from '../document/documentScan';
import { EditorReferences } from '../document/editorReferences';
import { getVisibleLines } from '../document/visibleLines';
import { INLINE_MATCHERS } from './inline';
import { showsSource } from './selection';
import { LINE_DECORATORS } from './lines';

const MAX_INLINE_MATCHES_PER_LINE = 1000;

/** Render the Pandoc syntax in the visible lines of an editor, except for tables and text styles. */
export function createDecorations(
    view: EditorView,
    settings: PandocExtendedMarkdownSettings,
    host: Omit<PreviewContext, 'references'>
): DecorationSet {
    const { doc } = view.state;
    const scan = DocumentScan.of(doc, settings);
    const context: DecorationContext = {
        view, settings, scan, preview: { ...host, references: EditorReferences.of(view, scan) }
    };
    const decorations: Range<Decoration>[] = [];
    for (const { first, last } of getVisibleLines(view)) {
        for (let number = first; number <= last; number++) {
            const line = doc.line(number);
            const content = scan.lines.get(number);
            LINE_DECORATORS.forEach(decorate => decorations.push(...decorate(line, content, context)));
            decorations.push(...decorateInlineSyntax(line, content, context));
        }
    }
    return RangeSet.of(decorations, true);
}

function decorateInlineSyntax(
    line: Line,
    { inlines }: DocumentLine,
    context: DecorationContext
): Range<Decoration>[] {
    if (!inlines) {
        return [];
    }
    const { view } = context;
    const { run, runLine, start } = inlines;
    const matches = INLINE_MATCHERS
        .flatMap(findMatches => findMatches(line.text.slice(start), line.from + start, context))
        .filter(({ from, to, canIncludeCode }) => !showsSource(view, from, to) &&
            (canIncludeCode || !run.hasLiteral(runLine, from - line.from, to - line.from)))
        .sort((left, right) => left.from - right.from);
    // The browser needs long for lines with thousands of elements, so their rest is source.
    const shown = matches.length > MAX_INLINE_MATCHES_PER_LINE
        ? matches.filter(match => isVisible(match, view)).slice(0, MAX_INLINE_MATCHES_PER_LINE)
        : matches;
    return removeOverlaps(shown).map(({ from, to, decoration }) => decoration.range(from, to));
}

/** Of several matches for the same text, the first one is shown. */
function removeOverlaps(matches: readonly InlineMatch[]): InlineMatch[] {
    let end = 0;
    return matches.filter(({ from, to, isStyle }) => {
        if (isStyle) {
            return true;
        }
        const isFree = from >= end;
        end = isFree ? to : end;
        return isFree;
    });
}

function isVisible({ from, to }: InlineMatch, { visibleRanges }: EditorView): boolean {
    return visibleRanges.some(range => to > range.from && from < range.to);
}
