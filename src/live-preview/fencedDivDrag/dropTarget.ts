import type { EditorView } from '@codemirror/view';
import type { PandocExtendedMarkdownSettings } from '../../core/settings';
import type { LineRange } from './moveBlock';

import { DocumentScan } from '../pipeline/context/documentScan';
import { isLineInCodeRegion } from '../pipeline/utils/codeDetection';

/** Where a dragged block would go. */
export interface DropTarget {
    /** The line which it would be in front of, whose number is one too high at the end of the note. */
    insertLine: number;
    /** The position on the screen between this line and the one before. */
    top: number;
    isValid: boolean;
}

type VerticalBounds = Pick<DOMRect, 'top' | 'bottom'>;

export function getDropTarget(
    view: EditorView,
    event: MouseEvent,
    block: LineRange,
    settings: PandocExtendedMarkdownSettings
): DropTarget | null {
    const { doc } = view.state;
    const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (position === null) {
        return getEndTarget(view, event, block);
    }
    const line = doc.lineAt(position).number;
    const { top, bottom } = getLineElement(view, event)?.getBoundingClientRect() ?? getLineBounds(view, line);
    const isLowerHalf = event.clientY > (top + bottom) / 2;
    const insertLine = isLowerHalf ? line + 1 : line;
    return {
        insertLine,
        top: isLowerHalf ? bottom : top,
        isValid: !isBesideBlock(insertLine, block) &&
            !isLineInCodeRegion(line, doc, DocumentScan.of(doc, settings).codeBlocks)
    };
}

/** The empty space below the last line stands for the end of the note. */
function getEndTarget(view: EditorView, event: MouseEvent, block: LineRange): DropTarget | null {
    const { lines } = view.state.doc;
    const top = getLineBounds(view, lines).bottom;
    const { left, right } = view.dom.getBoundingClientRect();
    if (event.clientY < top || event.clientX < left || event.clientX > right) {
        return null;
    }
    return { insertLine: lines + 1, top, isValid: !isBesideBlock(lines + 1, block) };
}

function isBesideBlock(insertLine: number, { startLine, endLine }: LineRange): boolean {
    return insertLine >= startLine && insertLine <= endLine + 1;
}

function getLineElement(view: EditorView, event: MouseEvent): Element | null {
    const line = document.elementFromPoint(event.clientX, event.clientY)?.closest('.cm-line');
    return line && view.dom.contains(line) ? line : null;
}

function getLineBounds(view: EditorView, lineNumber: number): VerticalBounds {
    const { from, to } = view.state.doc.line(lineNumber);
    const { top, bottom } = view.dom.getBoundingClientRect();
    const start = view.coordsAtPos(from);
    return { top: start?.top ?? top, bottom: (view.coordsAtPos(to) ?? start)?.bottom ?? bottom };
}
