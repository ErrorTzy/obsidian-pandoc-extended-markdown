/**
 * Shows the literal source of a table while it is edited. Live Preview reads the
 * same text as ordinary Markdown and hides or replaces parts of it, such as the
 * `==` in a grid separator, which would misalign the columns being edited.
 */
import { EditorState, Extension, Prec, Range } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, WidgetType } from '@codemirror/view';

import { CSS_CLASSES } from '../../core/constants';

import { isDashLine } from '../../shared/blocks/sourceLines';
import { addSourceClick } from './tableInteractions';

export interface DocumentRange {
    from: number;
    to: number;
}

type DecorationSource = DecorationSet | ((view: EditorView) => DecorationSet);

/** Repeats hidden text in place. The editor reveals the text once the cursor reaches it. */
class LiteralTextWidget extends WidgetType {
    constructor(private readonly text: string) {
        super();
    }

    eq(other: WidgetType): boolean {
        return other instanceof LiteralTextWidget && other.text === this.text;
    }

    toDOM(): HTMLElement {
        const element = document.createElement('span');
        element.textContent = this.text;
        return element;
    }

    ignoreEvent(): boolean {
        return false;
    }
}

/** Stands in for a line of dashes, which Live Preview would draw as a rule. */
class LiteralLineWidget extends WidgetType {
    constructor(private readonly text: string) {
        super();
    }

    eq(other: WidgetType): boolean {
        return other instanceof LiteralLineWidget && other.text === this.text;
    }

    toDOM(view: EditorView): HTMLElement {
        const element = document.createElement('div');
        element.className = `cm-line ${CSS_CLASSES.TABLE_SOURCE}`;
        element.textContent = this.text;
        addSourceClick(element, event => {
            const column = getClickedColumn(element, event.clientX);
            view.dispatch({ selection: { anchor: view.posAtDOM(element) + column } });
            view.focus();
        });
        return element;
    }
}

/** Every character of a source line has the same width. */
function getClickedColumn(element: HTMLElement, x: number): number {
    const length = element.textContent?.length ?? 0;
    const range = document.createRange();
    range.selectNodeContents(element);
    const { left, width } = range.getBoundingClientRect();
    if (width === 0) {
        return 0;
    }
    return Math.min(length, Math.max(0, Math.round((x - left) / width * length)));
}

/** Style the lines of a table being edited, and keep its dashed lines as text. */
export function createSourceLineDecorations(
    state: EditorState,
    startLine: number,
    endLine: number
): Range<Decoration>[] {
    return Array.from({ length: endLine - startLine + 1 }, (_, index) => {
        const line = state.doc.line(startLine + index);
        const isActive = state.selection.ranges.some(range =>
            range.from <= line.to && range.to >= line.from);
        return isActive || !isDashLine(line.text)
            ? Decoration.line({ class: CSS_CLASSES.TABLE_SOURCE }).range(line.from)
            : Decoration.replace({
                widget: new LiteralLineWidget(line.text),
                block: true
            }).range(line.from, line.to);
    });
}

/**
 * Undo inline replacements by other extensions. A decoration function runs after
 * every plugin has updated, so it sees the replacements which are about to apply.
 */
export function literalTableSource(
    getEditedRanges: (state: EditorState) => readonly DocumentRange[]
): Extension {
    const source = (view: EditorView): DecorationSet => {
        const ranges = getEditedRanges(view.state);
        if (ranges.length === 0) {
            return Decoration.none;
        }
        const hidden = view.state.facet(EditorView.decorations)
            .filter(other => other !== source)
            .flatMap(other => ranges.flatMap(range => findHiddenText(view, other, range)));
        return createLiteralDecorations(view.state, hidden);
    };
    return Prec.highest(EditorView.decorations.of(source));
}

function findHiddenText(
    view: EditorView,
    source: DecorationSource,
    range: DocumentRange
): DocumentRange[] {
    const hidden: DocumentRange[] = [];
    const decorations = typeof source === 'function' ? source(view) : source;
    decorations.between(range.from, range.to, (from, to, decoration) => {
        const isReplacement = decoration.point && to > from;
        // Whole-line widgets include Obsidian's table editor, which stays in place.
        if (isReplacement && !(decoration.spec as { block?: boolean }).block) {
            hidden.push({ from, to });
        }
    });
    return hidden;
}

function createLiteralDecorations(state: EditorState, hidden: DocumentRange[]): DecorationSet {
    const decorations: Range<Decoration>[] = [];
    let covered = -1;
    hidden
        .sort((left, right) => left.from - right.from || right.to - left.to)
        .forEach(({ from, to }) => {
            const start = Math.max(from, covered);
            if (start >= to || state.doc.lineAt(start).to < to) {
                return;
            }
            decorations.push(Decoration.replace({
                widget: new LiteralTextWidget(state.doc.sliceString(start, to)),
                inclusive: true
            }).range(start, to));
            covered = to;
        });
    return Decoration.set(decorations);
}
