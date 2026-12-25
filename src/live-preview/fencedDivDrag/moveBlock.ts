import type { Text, TransactionSpec } from '@codemirror/state';
import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';

import { DocumentScan } from '../pipeline/context/documentScan';

/** One-based numbers of the first and the last line. */
export interface LineRange {
    startLine: number;
    endLine: number;
}

/** Find the div whose rail is at a depth beside a line. Those without a closing fence have no end. */
export function findDivAtRail(
    doc: Text,
    lineNumber: number,
    railDepth: number,
    settings: PandocExtendedMarkdownSettings
): LineRange | null {
    let div = DocumentScan.of(doc, settings).fencedDivs.getInnermost(lineNumber - 1);
    while (div && div.depth >= railDepth) {
        div = div.parent;
    }
    return div?.depth === railDepth - 1 && div.isClosed
        ? { startLine: div.startLine + 1, endLine: div.endLine + 1 }
        : null;
}

/**
 * Move lines in front of another one, or to the end if there is none with its number. They get
 * blank lines around them, and the lines which they were between stay separate.
 */
export function moveBlock(doc: Text, block: LineRange, insertLine: number): TransactionSpec | null {
    const removed = getRemovedLines(doc, block);
    if (insertLine >= removed.startLine && insertLine <= removed.endLine + 1) {
        return null;
    }
    const removal = getLineChange(doc, removed);
    const isAtEnd = insertLine > doc.lines;
    const position = isAtEnd ? doc.length : doc.line(insertLine).from;
    const prefix = (isAtEnd ? '\n' : '') + (isBlankOrMissing(doc, insertLine - 1) ? '' : '\n');
    const suffix = isAtEnd ? '' : isBlankOrMissing(doc, insertLine) ? '\n' : '\n\n';
    const text = doc.sliceString(doc.line(block.startLine).from, doc.line(block.endLine).to);
    const shift = removal.from < position ? removal.from - removal.to : 0;
    return {
        changes: [removal, { from: position, insert: prefix + text + suffix }],
        selection: { anchor: position + shift + prefix.length }
    };
}

/** The blank line before the block goes along with it if there is another one after it. */
function getRemovedLines(doc: Text, { startLine, endLine }: LineRange): LineRange {
    const hasBlankLines = startLine > 1 &&
        isBlankOrMissing(doc, startLine - 1) && isBlankOrMissing(doc, endLine + 1);
    return { startLine: hasBlankLines ? startLine - 1 : startLine, endLine };
}

/** Lines are removed with the line break after them, or the one before them at the end. */
function getLineChange(doc: Text, { startLine, endLine }: LineRange): { from: number; to: number } {
    const from = doc.line(startLine).from;
    return endLine < doc.lines
        ? { from, to: doc.line(endLine + 1).from }
        : { from: Math.max(0, from - 1), to: doc.length };
}

function isBlankOrMissing(doc: Text, lineNumber: number): boolean {
    return lineNumber < 1 || lineNumber > doc.lines || doc.line(lineNumber).text.trim() === '';
}
