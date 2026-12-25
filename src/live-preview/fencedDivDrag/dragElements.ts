import type { EditorView } from '@codemirror/view';
import type { DropTarget } from './dropTarget';
import type { LineRange } from './moveBlock';

const RAIL_HIT_PADDING_PX = 5;
const DEFAULT_RAIL_WIDTH_PX = 3;
const DEFAULT_NEST_INDENT_EM = 1.5;
const DEFAULT_FONT_SIZE_PX = 16;
const DEPTH_CLASS = /^cm-pem-fenced-div-depth-(\d+)$/;
const GHOST_CLASS = 'pem-fenced-div-drag-ghost';
const DROP_INDICATOR_CLASS = 'pem-fenced-div-drop-indicator';
const INVALID_CLASS = 'is-invalid';

/** Get which rail of a line the pointer is on. The outermost one has the depth 1. */
export function getRailDepth(event: MouseEvent, line: HTMLElement): number | null {
    const offsetX = event.clientX - line.getBoundingClientRect().left;
    const style = window.getComputedStyle(line);
    const fontSize = Number.parseFloat(style.fontSize) || DEFAULT_FONT_SIZE_PX;
    const railWidth = toPixels(style.getPropertyValue('--pem-fenced-div-rail-width'), fontSize) ||
        DEFAULT_RAIL_WIDTH_PX;
    const nestIndent = toPixels(style.getPropertyValue('--pem-fenced-div-nest-indent'), fontSize) ||
        fontSize * DEFAULT_NEST_INDENT_EM;

    for (let index = 0; index < getLineDepth(line); index++) {
        const railOffset = nestIndent * index;
        if (offsetX >= railOffset - RAIL_HIT_PADDING_PX &&
            offsetX <= railOffset + railWidth + RAIL_HIT_PADDING_PX) {
            return index + 1;
        }
    }
    return null;
}

/** Show a copy of the visible lines of a block while it is dragged. */
export function createDragGhost(view: EditorView, block: LineRange): HTMLElement {
    const lines = getVisibleLines(view, block);
    const { left, width } = (lines[0] ?? view.dom).getBoundingClientRect();
    const ghost = createOverlay(GHOST_CLASS, left, width);
    ghost.append(...lines.map(line => line.cloneNode(true)));
    return ghost;
}

export function createDropIndicator(view: EditorView): HTMLElement {
    const { left, width } = view.contentDOM.getBoundingClientRect();
    return createOverlay(DROP_INDICATOR_CLASS, left, width);
}

/** Move the ghost or the indicator, which stay where they are while there is no target. */
export function positionAtTarget(element: HTMLElement, target: DropTarget | null): void {
    element.classList.toggle(INVALID_CLASS, !target?.isValid);
    if (target) {
        element.style.transform = `translate3d(0, ${Math.round(target.top)}px, 0)`;
    }
}

function createOverlay(className: string, left: number, width: number): HTMLElement {
    const overlay = document.body.createDiv({ cls: className });
    overlay.style.left = `${Math.round(left)}px`;
    overlay.style.width = `${Math.round(width)}px`;
    return overlay;
}

/**
 * Only the lines of nested divs have a class with their depth. It stops at `MAX_DEPTH_CLASS`, so that
 * deeper divs only move along with the ones around them.
 */
function getLineDepth(line: HTMLElement): number {
    const depths = Array.from(line.classList, name => Number(DEPTH_CLASS.exec(name)?.[1] ?? 1));
    return Math.max(1, ...depths);
}

function toPixels(value: string, fontSize: number): number {
    const number = Number.parseFloat(value) || 0;
    return value.trim().endsWith('em') ? number * fontSize : number;
}

function getVisibleLines(view: EditorView, { startLine, endLine }: LineRange): HTMLElement[] {
    const { doc } = view.state;
    return Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.cm-line.cm-pem-fenced-div-line'))
        .filter(line => {
            const { number } = doc.lineAt(view.posAtDOM(line));
            return number >= startLine && number <= endLine;
        });
}
