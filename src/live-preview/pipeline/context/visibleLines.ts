import type { EditorView } from '@codemirror/view';

/** One-based numbers of the first and the last line. */
export interface LineRange {
    first: number;
    last: number;
}

/** Lines which are rendered around the visible ones, so that scrolling shows them at once. */
const LINE_MARGIN = 20;

/** Get the lines to decorate. Those in folded text are not among them. */
export function getVisibleLines({ state: { doc }, viewport, visibleRanges }: EditorView): LineRange[] {
    const ranges = visibleRanges.length > 0 ? visibleRanges : [viewport];
    const lines: LineRange[] = [];
    for (const { from, to } of ranges) {
        const first = doc.lineAt(from).number;
        const last = doc.lineAt(Math.max(from, to - 1)).number;
        const previous = lines[lines.length - 1];
        if (previous && first <= previous.last + 1) {
            previous.last = Math.max(previous.last, last);
        } else {
            lines.push({ first, last });
        }
    }
    lines[0].first = Math.max(1, lines[0].first - LINE_MARGIN);
    lines[lines.length - 1].last = Math.min(doc.lines, lines[lines.length - 1].last + LINE_MARGIN);
    return lines;
}
