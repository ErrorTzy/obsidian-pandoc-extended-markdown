/**
 * Obsidian finds the position of a line by the height of its section. A fenced div shows the
 * content of all its sections in the first one, so that the others have none: links to headings
 * would lead to the end of the div, and the position in it would be lost between the views.
 */
import type { App } from 'obsidian';

import type {
    ExtendedPreviewRenderer,
    ExtendedPreviewSection,
    PreviewScrollOptions
} from '../../shared/types/obsidian-extended';

import { getPreviewViews } from './previewSections';
import { LINE_ATTRIBUTE, getMovedContentStart } from './sectionContent';

/** An element which shows a line of the source at its top. */
interface LineElement {
    line: number;
    element: HTMLElement;
}

/** The sections which are shown in the first one of them. */
interface SectionGroup {
    host: HTMLElement;
    /** The starts of the sections, in the order of their lines. */
    starts: LineElement[];
    endLine: number;
}

type ScrollMethods = Required<Pick<ExtendedPreviewRenderer, 'applyScroll' | 'getScroll'>>;

const originalMethods = new WeakMap<ExtendedPreviewRenderer, ScrollMethods>();

/** Let a preview also find the lines whose content another section shows. */
export function followMovedContent(renderer: ExtendedPreviewRenderer | null): void {
    const { applyScroll, getScroll, previewEl } = renderer ?? {};
    if (!renderer || !applyScroll || !getScroll || !previewEl || originalMethods.has(renderer)) {
        return;
    }
    originalMethods.set(renderer, { applyScroll, getScroll });
    renderer.applyScroll = (line, options) => {
        const isApplied = applyScroll.call(renderer, line, options) as boolean;
        if (isApplied) {
            scrollToMovedLine(renderer, previewEl, line, options);
        }
        return isApplied;
    };
    renderer.getScroll = () => {
        const line = getScroll.call(renderer) as number | null;
        return line === null ? null : findScrolledLine(renderer, previewEl, line) ?? line;
    };
}

/** Undo `followMovedContent` for all open notes. */
export function restoreScrollMethods(app: App): void {
    getPreviewViews(app).forEach(({ previewMode }) => {
        const renderer = previewMode?.renderer;
        const methods = renderer && originalMethods.get(renderer);
        if (renderer && methods) {
            Object.assign(renderer, methods);
            originalMethods.delete(renderer);
        }
    });
}

function scrollToMovedLine(
    renderer: ExtendedPreviewRenderer,
    previewEl: HTMLElement,
    line: number,
    { center, highlight }: PreviewScrollOptions = {}
): void {
    const group = findGroup(renderer.sections ?? [], Math.floor(line));
    if (!group) {
        return;
    }
    const starts = addListItems(group, findLast(group.starts, start => start.line <= line));
    const index = findLast(starts, start => start.line <= line);
    const { element, line: startLine } = starts[index];
    const top = getTop(element, previewEl);
    const lineHeight = (getEnd(group, starts, index, previewEl) - top) /
        (getEndLine(group, starts, index) - startLine);
    const offset = lineHeight * (line - startLine) -
        (center ? (previewEl.clientHeight - lineHeight) / 2 : 0);
    previewEl.scrollTop = Math.max(0, top + offset);
    if (highlight && element !== group.host) {
        renderer.highlightEl?.(element);
    }
}

/** Get the line at the top of the visible part, if a group of sections is there. */
function findScrolledLine(
    renderer: ExtendedPreviewRenderer,
    previewEl: HTMLElement,
    /** The line which Obsidian finds, which is one of the group in any case. */
    foundLine: number
): number | null {
    const group = findGroup(renderer.sections ?? [], Math.floor(foundLine));
    if (!group) {
        return null;
    }
    const { scrollTop } = previewEl;
    const isAbove = ({ element }: LineElement): boolean => getTop(element, previewEl) <= scrollTop;
    if (!isAbove(group.starts[0])) {
        return null;
    }
    const starts = addListItems(group, findLast(group.starts, isAbove));
    const index = findLast(starts, isAbove);
    const top = getTop(starts[index].element, previewEl);
    const height = getEnd(group, starts, index, previewEl) - top;
    const part = height > 0 ? Math.min(1, (scrollTop - top) / height) : 0;
    return starts[index].line + part * (getEndLine(group, starts, index) - starts[index].line);
}

/** Find the sections which are shown together with the one of a line, if there are others. */
function findGroup(sections: readonly ExtendedPreviewSection[], line: number): SectionGroup | null {
    // The title, properties, and footer of a note have the position of its start.
    const own = sections.filter(({ el }) => !el.classList.contains('mod-ui'));
    let hostIndex = findLast(own, ({ start }) => start.line <= line);
    while (hostIndex > 0 && !own[hostIndex].el.hasChildNodes()) {
        hostIndex--;
    }
    const host = own[hostIndex]?.el;
    if (!host?.isConnected) {
        return null;
    }
    const starts = [{ line: own[hostIndex].start.line, element: host }];
    let end = hostIndex + 1;
    for (; end < own.length && !own[end].el.hasChildNodes(); end++) {
        const element = getMovedContentStart(own[end].el);
        if (element && host.contains(element)) {
            starts.push({ line: own[end].start.line, element });
        }
    }
    const endLine = own[end]?.start.line ?? own[end - 1].end.line + 1;
    return starts.length > 1 ? { host, starts, endLine } : null;
}

/** Add the items of the lists in a section, which can be long. */
function addListItems({ host, starts, endLine }: SectionGroup, index: number): LineElement[] {
    const { element: { parentElement }, line: startLine } = starts[index];
    const nextLine = starts[index + 1]?.line ?? endLine;
    // The lines of items count from the start of the section which shows them.
    const items = Array.from((index === 0 ? host : parentElement ?? host)
        .querySelectorAll<HTMLElement>(`li[${LINE_ATTRIBUTE}]`))
        .map(element => ({ element, line: starts[0].line + Number(element.getAttribute(LINE_ATTRIBUTE)) }))
        .filter(({ line }) => line > startLine && line < nextLine);
    return [...starts.slice(0, index + 1), ...items, ...starts.slice(index + 1)];
}

function getTop(element: HTMLElement, previewEl: HTMLElement): number {
    return element.getBoundingClientRect().top - previewEl.getBoundingClientRect().top +
        previewEl.scrollTop;
}

function getEnd(
    { host }: SectionGroup,
    starts: readonly LineElement[],
    index: number,
    previewEl: HTMLElement
): number {
    const next = starts[index + 1];
    return next ? getTop(next.element, previewEl) : getTop(host, previewEl) + host.offsetHeight;
}

function getEndLine({ endLine }: SectionGroup, starts: readonly LineElement[], index: number): number {
    return Math.max(starts[index].line + 1, starts[index + 1]?.line ?? endLine);
}

/** Find the last item of a sorted list which matches, or the first one if none does. */
function findLast<T>(items: readonly T[], matches: (item: T) => boolean): number {
    let start = 0;
    let end = items.length;
    while (end - start > 1) {
        const middle = Math.floor((start + end) / 2);
        if (matches(items[middle])) {
            start = middle;
        } else {
            end = middle;
        }
    }
    return start;
}
