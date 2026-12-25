import type { EditorView } from '@codemirror/view';

/**
 * Whether the selection makes the editor show the source of a range. A cursor also does at its
 * ends, except for the one after a marker, as the text of the item starts there.
 */
export function showsSource(view: EditorView, from: number, to: number, isMarker = false): boolean {
    return view.state.selection.ranges.some(range => range.empty
        ? range.from >= from && (range.from < to || (!isMarker && range.from === to))
        : range.from < to && range.to > from);
}
