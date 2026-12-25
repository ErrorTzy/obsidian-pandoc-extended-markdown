import type { App } from 'obsidian';

import type { ExtendedPreviewRenderer } from '../../../shared/types/obsidian-extended';
import type { ReadingModeContext } from '../../pipeline/types';
import type { Loading, SectionProcessor } from './regionRenderer';

import { withErrorBoundary } from '../../../shared/utils/errorHandler';
import { getElementNodes } from '../../utils/domUtils';
import { PreviewSections, findPreviewRenderer, readSectionPositions } from '../../utils/previewSections';
import { renderNoteTables } from './noteTables';
import { PreviewSection } from './previewSection';
import { RegionRenderer } from './regionRenderer';
import { getNoteReferences } from './renderedNotes';
import { findRegionOf, findTableRegions, getOverlapping } from './tableRegions';
import { getTableSource } from './tableSource';

/** Removed sections are only noticed when positions are refreshed. */
const MAX_UNCHECKED_SECTIONS = 200;

/**
 * Shows the tables of one preview. Obsidian splits most tables into several
 * sections. They are emptied one after another, and the last one shows the table.
 * It is then complete before Obsidian measures its height.
 */
export class TablePreview {
    private readonly sections = new Map<HTMLElement, PreviewSection>();
    /** The sections with blocks of the note, in the order of their lines. */
    private ordered: PreviewSection[] = [];
    private readonly regionRenderer: RegionRenderer;
    private latest: ReadingModeContext | null = null;
    private text: string | null = null;
    private checkedSections = 0;
    /** Whether Obsidian has removed sections since the positions were read. */
    private hasRemovals = false;
    private isUpdatePending = false;
    /** Whether Obsidian has rendered or removed no section since the last refresh. */
    private isRefreshed = false;

    constructor(
        /** Element which holds all sections. */
        private readonly container: HTMLElement,
        private readonly runPipeline: SectionProcessor
    ) {
        this.regionRenderer = new RegionRenderer(runPipeline, this.findNoteReference);
    }

    get sourcePath(): string | null {
        return this.latest?.sourcePath ?? null;
    }

    /** Process a section after Obsidian has rendered it. */
    process(context: ReadingModeContext): Loading {
        const { element, sectionInfo } = context;
        if (!sectionInfo) {
            return;
        }
        const { text } = sectionInfo;
        const isEdit = this.text !== null && this.text !== text;
        const isKnown = this.sections.has(element);
        this.forget(element);
        const section = new PreviewSection(context, sectionInfo, this.handleRemoval);
        this.sections.set(element, section);
        this.addInOrder(section);
        this.latest = context;
        this.text = text;
        this.isRefreshed = false;
        if (isEdit || this.hasRemovals || this.sections.size > 2 * this.checkedSections + MAX_UNCHECKED_SECTIONS) {
            this.refreshPositions();
        }
        if (isEdit || isKnown) {
            // Obsidian keeps sections with the same HTML, which may no longer be a table.
            this.requestUpdate();
        }

        const source = getTableSource(text, context.config);
        if (section.isFootnotes) {
            this.processSection(section);
            return renderNoteTables(element, source, context, this.findNoteReference);
        }
        if (getOverlapping(source.blocks, section).length === 0) {
            this.processSection(section);
            return;
        }
        section.claim();
        const region = findRegionOf(section, source.blocks, this.ordered);
        if (region && region.sections[region.sections.length - 1] === section) {
            return this.regionRenderer.show(region, source);
        }
    }

    /** Follow edits which left the HTML of sections as it was, once all are rendered. */
    refresh(): void {
        if (this.isRefreshed && this.getCurrentText() === this.text) {
            return;
        }
        this.refreshPositions();
        this.update(true);
        this.isRefreshed = true;
    }

    /** Wait for other sections of the same pass, all before anything is painted. */
    private requestUpdate(): void {
        if (this.isUpdatePending) {
            return;
        }
        this.isUpdatePending = true;
        void Promise.resolve().then(() => {
            this.isUpdatePending = false;
            if (this.hasRemovals) {
                this.refreshPositions();
            }
            this.update(false);
        });
    }

    private update(isComplete: boolean): void {
        withErrorBoundary(() => {
            if (this.latest === null || this.text === null) {
                return;
            }
            const source = getTableSource(this.text, this.latest.config);
            const regions = findTableRegions(source.blocks, this.ordered);
            const contents = this.ordered.map(getContentState);
            const shown = new Set(regions.flatMap(({ sections }) => sections));
            this.sections.forEach(section => {
                if (section.isClaimed && !shown.has(section) &&
                    (isComplete || getOverlapping(source.blocks, section).length === 0)) {
                    this.release(section);
                }
            });
            const loading = regions.map(region => this.regionRenderer.show(region, source));
            this.regionRenderer.removeDisplacedTables();
            const changed = this.ordered.filter((section, index) => getContentState(section) !== contents[index]);
            if (changed.length > 0) {
                void Promise.all(loading.map(promise => promise ?? Promise.resolve()))
                    .then(() => this.measure(changed));
            }
        }, undefined, 'Render tables in reading mode');
    }

    /** Obsidian only measures the sections which it renders itself. */
    private measure(sections: readonly PreviewSection[]): void {
        const preview = PreviewSections.read(this.latest?.app, this.container);
        sections.forEach(({ element }) => preview?.markChanged(element));
        preview?.measureChanged();
    }

    private addInOrder(section: PreviewSection): void {
        if (section.isFootnotes) {
            return;
        }
        let index = this.ordered.length;
        while (index > 0 && this.ordered[index - 1].lineStart > section.lineStart) {
            index--;
        }
        this.ordered.splice(index, 0, section);
    }

    private getRenderer(): ExtendedPreviewRenderer | null {
        return findPreviewRenderer(this.latest?.app as App | undefined, this.container);
    }

    /** The text which Obsidian shows, even if it had nothing to render after an edit. */
    private getCurrentText(): string | null {
        const { lastText } = this.getRenderer() ?? {};
        if (lastText !== undefined) {
            return lastText;
        }
        const [section] = Array.from(this.sections.values());
        return section?.context.postProcessorContext.getSectionInfo(section.element)?.text ?? null;
    }

    private refreshPositions(): void {
        this.hasRemovals = false;
        const positions = readSectionPositions(this.getRenderer());
        for (const section of Array.from(this.sections.values())) {
            const { context, element } = section;
            const info = positions
                ? positions.get(element)
                : context.postProcessorContext.getSectionInfo(element);
            if (info) {
                section.lineStart = info.lineStart;
                section.lineEnd = info.lineEnd;
                this.text = info.text;
            } else {
                this.forget(section.element);
            }
        }
        this.ordered.sort((left, right) => left.lineStart - right.lineStart);
        this.checkedSections = this.sections.size;
    }

    private processSection(section: PreviewSection): void {
        const { context, lineStart, lineEnd } = section;
        section.isProcessed = true;
        this.runPipeline(context, { text: this.text ?? '', lineStart, lineEnd });
    }

    /** Show a section as Obsidian rendered it, now that it is no longer part of a table. */
    private release(section: PreviewSection): void {
        this.regionRenderer.discard(section);
        section.restore();
        if (!section.isProcessed) {
            this.processSection(section);
        }
    }

    /** Drop a section which is gone, or which Obsidian has just rendered from scratch. */
    private forget(element: HTMLElement): void {
        const section = this.sections.get(element);
        this.sections.delete(element);
        if (section && !section.isFootnotes) {
            this.ordered.splice(this.ordered.indexOf(section), 1);
        }
        if (section && this.regionRenderer.keepMovedTable(section)) {
            this.requestUpdate();
        }
        section?.abandon();
    }

    private readonly handleRemoval = (section: PreviewSection): void => {
        if (this.sections.get(section.element) === section) {
            this.isRefreshed = false;
            this.hasRemovals = true;
            this.requestUpdate();
        }
    };

    private readonly findNoteReference = (label: string): HTMLElement | null => {
        for (const { element, originalNodes } of Array.from(this.sections.values())) {
            for (const root of [element, ...getElementNodes(originalNodes)]) {
                const reference = getNoteReferences(root).find(note => note.label === label);
                if (reference) {
                    return reference.element;
                }
            }
        }
        return null;
    };
}

/** Something which is another one whenever a section shows something else. */
function getContentState({ isClaimed, rendered }: PreviewSection): object | boolean {
    return rendered ?? isClaimed;
}
