import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { DocumentDiv, DocumentDivs } from '../../../shared/utils/documentDivs';
import type { ReadingModeContext } from '../../pipeline/types';
import type { DivSection } from './shownDiv';

import { updateFencedDivLabels } from '../../../shared/utils/documentDivs';
import { followMovedContent } from '../../utils/movedContentScroll';
import { refreshPreviews } from '../../utils/previewRefresh';
import { PreviewSections, findPreviewRenderer } from '../../utils/previewSections';
import { TimeBudget } from '../../utils/timeBudget';
import { scheduleCoordinatedFencedDivRun } from './processingCoordinator';
import { processHydratedFencedDivReferences, updateFencedDivReferences } from './rendering';
import { ShownDiv } from './shownDiv';
import { readSourceDivs } from './sourceDivs';

const previews = new WeakMap<HTMLElement, DivPreview>();

/**
 * Show the fenced divs of a preview, now that Obsidian has rendered one of its sections. Returns
 * false if the element is not a section, or if the renderer does not tell what sections it has.
 */
export function processDivSection(context: ReadingModeContext): boolean {
    const { containerEl } = context.postProcessorContext as ExtendedPostProcessorContext;
    if (!containerEl || !context.sectionInfo || !context.config.enableFencedDivs) {
        return false;
    }
    let preview = previews.get(containerEl);
    if (!preview) {
        if (!PreviewSections.read(context.app, containerEl)) {
            return false;
        }
        preview = new DivPreview(containerEl, context);
        previews.set(containerEl, preview);
    }
    preview.process(context);
    return true;
}

/** Whether an element is in a note whose divs are shown, such as the output of another plugin. */
export function isInDivPreview(element: HTMLElement): boolean {
    const container = element.closest<HTMLElement>('.markdown-preview-section');
    return container !== null && previews.has(container);
}

/** Update divs after edits for which Obsidian renders nothing, such as removing a fence. */
export function refreshFencedDivPreviews(app: App, changedFile?: TFile): void {
    refreshPreviews(app, previews, changedFile);
}

/** The fenced divs of a preview, whose sections share it through their container. */
class DivPreview {
    private shownDivs: ShownDiv[] = [];
    /** The divs which the preview shows, and its references refer to. */
    private source: DocumentDivs | null = null;
    private readonly renderedSections = new Set<HTMLElement>();
    private observer: MutationObserver | null = null;
    private readonly budget = new TimeBudget();
    private isScheduled = false;

    constructor(
        private readonly container: HTMLElement,
        /** The latest one, as all sections have the same note. */
        private context: ReadingModeContext
    ) {}

    get sourcePath(): string {
        return this.context.sourcePath;
    }

    process(context: ReadingModeContext): void {
        this.context = context;
        this.renderedSections.add(context.element);
        if (this.isScheduled) {
            return;
        }
        this.isScheduled = true;
        scheduleCoordinatedFencedDivRun(this.container, async () => {
            await this.waitForOtherSections();
            this.isScheduled = false;
            this.update();
        });
    }

    /** Follow an edit after which Obsidian may have rendered nothing. */
    refresh(): void {
        const { app, config } = this.context;
        const text = findPreviewRenderer(app as App | undefined, this.container)?.lastText;
        if (typeof text === 'string' && readSourceDivs(text, config) !== this.source) {
            this.update();
        }
    }

    /** Wait for those of the same pass, but update the divs before anything is painted. */
    private waitForOtherSections(): Promise<void> {
        const pause = this.budget.getPause();
        return pause > 0
            ? new Promise(resolve => window.setTimeout(resolve, pause))
            : Promise.resolve();
    }

    private update(): void {
        const start = performance.now();
        const preview = PreviewSections.read(this.context.app, this.container);
        if (preview) {
            const previousSource = this.source;
            this.source = readSourceDivs(preview.text, this.context.config);
            if (this.source.divs.length > 0 || this.shownDivs.length > 0) {
                this.showDivs(this.source, preview);
                followMovedContent(findPreviewRenderer(this.context.app as App | undefined, this.container));
                if (previousSource && previousSource !== this.source) {
                    this.updateReferences(this.source, preview);
                }
                preview.measureChanged();
            }
        }
        this.observeSections();
        this.renderedSections.clear();
        this.budget.spend(performance.now() - start);
    }

    /**
     * Obsidian does not tell when it only removes sections. As it also does so with sections which
     * are far from the visible part, this is only done for notes with divs.
     */
    private observeSections(): void {
        if (this.shownDivs.length === 0) {
            this.observer?.disconnect();
            this.observer = null;
        } else if (!this.observer) {
            this.observer = new MutationObserver(() => this.refresh());
            this.observer.observe(this.container, { childList: true });
        }
    }

    private showDivs(source: DocumentDivs, preview: PreviewSections): void {
        const document = { lines: source.shownLines, fences: source.fences };
        const regions = findRegions(source, document.lines, preview);
        const previousDivs = new Map(this.shownDivs.map(div => [div.firstSection, div]));
        const isRenderedAgain = (section: HTMLElement): boolean => this.renderedSections.has(section);
        const markChanged = (section: HTMLElement): void => preview.markChanged(section);

        this.shownDivs = regions.map(([{ element }]) => previousDivs.get(element) ?? new ShownDiv());
        // A section can be in another div now, which can only have it after this one has returned it.
        const currentCounts = new Map(this.shownDivs.map((div, index) =>
            [div, div.countCurrentSections(regions[index], isRenderedAgain)]));
        previousDivs.forEach(div =>
            div.removeSections(currentCounts.get(div) ?? 0, isRenderedAgain).forEach(markChanged));
        this.shownDivs.forEach((div, index) => {
            div.addSections(regions[index], document).forEach(markChanged);
            div.updatePositions(regions[index], document);
        });
    }

    /** References in other sections stay as they are when a div gets another number. */
    private updateReferences(source: DocumentDivs, preview: PreviewSections): void {
        const { config, counters: { fencedDivLabels: labels }, sourcePath } = this.context;
        updateFencedDivLabels(labels, source);
        for (const section of preview.sections) {
            updateFencedDivReferences(section, labels);
            if (labels.size > 0) {
                processHydratedFencedDivReferences(section, sourcePath, config);
            }
        }
    }
}

/** Find the sections of all divs, together for divs which share a section. */
function findRegions(
    { divs, fences }: DocumentDivs,
    lines: readonly string[],
    preview: PreviewSections
): DivSection[][] {
    const regions: DivSection[][] = [];
    /** The line after the last section. */
    let nextLine = 0;
    for (const { startLine, endLine } of divs.filter(({ depth }) => depth === 0)) {
        const region = startLine < nextLine ? regions[regions.length - 1] : [];
        nextLine = Math.max(nextLine, startLine);
        // The section with all footnotes has the position of the last line.
        const elements = preview.find(nextLine, endLine).sections
            .filter(element => !element.matches('.el-section'));
        // Obsidian renders the sections in their order, and calls again for the missing ones.
        const missing = elements.findIndex(element => !preview.isRendered(element));
        for (const element of missing < 0 ? elements : elements.slice(0, missing)) {
            const section = createDivSection(element, nextLine, lines, fences, preview);
            region.push(section);
            nextLine = section.endLine + 1;
        }
        if (region.length > 0 && region !== regions[regions.length - 1]) {
            regions.push(region);
        }
    }
    return regions;
}

function createDivSection(
    element: HTMLElement,
    firstFenceLine: number,
    lines: readonly string[],
    fences: DocumentDivs['fences'],
    preview: PreviewSections
): DivSection {
    const { lineStart = 0, lineEnd = 0 } = preview.getPosition(element) ?? {};
    const fenceLines: number[] = [];
    for (let line = firstFenceLine; line <= lineEnd; line++) {
        if (fences.has(line)) {
            fenceLines.push(line);
        }
    }
    const key = fenceLines.length === 0 ? '' : JSON.stringify([
        lines.slice(Math.min(lineStart, fenceLines[0]), lineEnd + 1),
        fenceLines.map(line => {
            const { depth, reference, startLine } = fences.get(line) as DocumentDiv;
            return [line - lineStart, line === startLine, depth, reference.blockTitleText !== ''];
        })
    ]);
    return { element, startLine: lineStart, endLine: lineEnd, fenceLines, key };
}
