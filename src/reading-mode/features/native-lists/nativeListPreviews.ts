import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { ReadingModeContext } from '../../pipeline/types';
import type { ListCorrection } from './listCorrections';

import { MarkdownRenderChild } from 'obsidian';

import { getDocumentLines } from '../../utils/documentAnalysis';
import { renderMarkdownFragment } from '../../utils/fragmentRenderer';
import { waitForFrames } from '../../utils/frames';
import { refreshPreviews } from '../../utils/previewRefresh';
import { PreviewSections, findPreviewRenderer } from '../../utils/previewSections';
import { TimeBudget } from '../../utils/timeBudget';
import { waitForFencedDivRun } from '../fenced-divs/processingCoordinator';
import { createTextProcessor } from '../tables/cellProcessor';
import { ShownLists, findListCorrections } from './listCorrections';

/** How long the corrections can keep Obsidian from showing anything else. */
const MAX_BLOCKING_MS = 20;

const previews = new WeakMap<HTMLElement, NativeListPreview>();

/** Show lists like Pandoc, now that Obsidian has rendered a section with its own rules. */
export function processNativeLists(context: ReadingModeContext): void {
    const { containerEl } = context.postProcessorContext as ExtendedPostProcessorContext;
    const container = containerEl ?? context.element.closest<HTMLElement>('.markdown-preview-section');
    if (!container || !context.sectionInfo) {
        return;
    }
    let preview = previews.get(container);
    if (!preview) {
        preview = new NativeListPreview(container, context);
        previews.set(container, preview);
    }
    preview.process(context);
}

/** Update lists after edits for which Obsidian renders nothing, such as adding a blank line. */
export function refreshNativeListPreviews(app: App, changedFile?: TFile): void {
    refreshPreviews(app, previews, changedFile);
}

/** Sections which show something else than Obsidian made of them, because of some lines. */
interface CorrectedSections {
    sections: readonly HTMLElement[];
    lines: readonly string[];
    /** The position of these lines after the start of the first section. */
    offset: number;
}

class NativeListPreview {
    private corrected: CorrectedSections[] = [];
    private readonly renderedSections = new Set<HTMLElement>();
    private shownText: string | null = null;
    private readonly budget = new TimeBudget();
    private isScheduled = false;
    /** Counts the runs, of which only the latest one goes on. */
    private run = 0;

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
        void this.schedule();
    }

    /** Follow an edit after which Obsidian may have rendered nothing. */
    refresh(): void {
        const text = findPreviewRenderer(this.context.app as App | undefined, this.container)?.lastText;
        if (typeof text === 'string' && text !== this.shownText) {
            void this.schedule();
        }
    }

    private async schedule(): Promise<void> {
        if (this.isScheduled) {
            return;
        }
        this.isScheduled = true;
        const pause = this.budget.getPause();
        if (pause > 0) {
            await wait(pause);
        }
        await waitForFrames();
        this.isScheduled = false;
        await this.correctLists();
    }

    private async correctLists(): Promise<void> {
        const run = ++this.run;
        const isCurrent = (): boolean => this.run === run;
        await waitForFencedDivRun(this.container);
        const { app, config, postProcessorContext } = this.context;
        const preview = PreviewSections.read(app, this.container, postProcessorContext);
        if (!preview || !isCurrent()) {
            return;
        }
        let start = performance.now();
        this.shownText = preview.text;
        this.renderOutdated(preview);
        const shown = new ShownLists(preview);
        for (const correction of findListCorrections(preview.text, config)) {
            if (performance.now() - start > MAX_BLOCKING_MS) {
                this.budget.spend(performance.now() - start);
                await wait(0);
                start = performance.now();
            }
            await this.apply(correction, shown, isCurrent);
            if (!isCurrent()) {
                break;
            }
        }
        preview.measureChanged();
        this.budget.spend(performance.now() - start);
    }

    private async apply(
        correction: ListCorrection,
        shown: ShownLists,
        isCurrent: () => boolean
    ): Promise<void> {
        let change = correction.find(shown);
        const source = change?.source;
        const rendered = document.createElement('div');
        if (source !== undefined) {
            // What Obsidian shows is better than nothing if it cannot render the source.
            await this.render(source, rendered).catch(() => rendered.replaceChildren());
            // Obsidian can have rendered other elements meanwhile.
            change = isCurrent() && rendered.hasChildNodes() ? correction.find(shown) : null;
        }
        if (change && change.source === source) {
            change.apply(rendered);
            this.rememberCorrected(correction, shown);
        }
    }

    private async render(source: string, target: HTMLElement): Promise<void> {
        const { context } = this;
        const child = new MarkdownRenderChild(target);
        context.postProcessorContext.addChild(child);
        await renderMarkdownFragment(source, target, context, child);
        createTextProcessor(context)(target);
    }

    private rememberCorrected({ startLine, endLine }: ListCorrection, shown: ShownLists): void {
        const { preview } = shown;
        const sections = shown.getSections(startLine, endLine);
        sections.forEach(section => preview.markChanged(section));
        const start = preview.getPosition(sections[0])?.lineStart ?? 0;
        // Obsidian renders a section again if its own lines change.
        if (sections.length > 1) {
            this.corrected.push({
                sections,
                offset: startLine - start,
                lines: getDocumentLines(preview.text).slice(startLine, endLine + 1)
            });
        }
    }

    /** Let Obsidian render the sections again which were corrected because of other lines. */
    private renderOutdated(preview: PreviewSections): void {
        const lines = getDocumentLines(preview.text);
        const outdated = new Set(this.renderedSections);
        const isCurrent = ({ sections, lines: corrected, offset }: CorrectedSections): boolean => {
            const start = (preview.getPosition(sections[0])?.lineStart ?? 0) + offset;
            return sections.every(section => preview.getPosition(section) && !outdated.has(section)) &&
                corrected.every((line, index) => line === lines[start + index]);
        };
        let count: number;
        do {
            count = this.corrected.length;
            this.corrected = this.corrected.filter(entry => {
                if (isCurrent(entry)) {
                    return true;
                }
                // Rendering a section again also takes back other corrections of it.
                entry.sections.forEach(section => outdated.add(section));
                return false;
            });
        } while (this.corrected.length < count);
        preview.renderAgain(Array.from(outdated).filter(section => !this.renderedSections.has(section)));
        this.renderedSections.clear();
    }
}

function wait(duration: number): Promise<void> {
    return new Promise(resolve => window.setTimeout(resolve, duration));
}
