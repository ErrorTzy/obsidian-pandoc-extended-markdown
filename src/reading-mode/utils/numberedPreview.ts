import type { App, TFile } from 'obsidian';

import type { ProcessorConfig } from '../../shared/types/processorConfig';
import type { ReadingModeContext } from '../pipeline/context';

import { refreshPreviews } from './previewRefresh';
import { PreviewSections, findPreviewRenderer } from './previewSections';
import { isInEmbed } from './sectionContent';

/** Something whose numbers depend on the whole note, such as examples. */
export interface NumberedFeature<Numbers> {
    isEnabled(config: ProcessorConfig): boolean;
    /** Whether a note can have something which is numbered. Others are not looked at again. */
    canBeIn(text: string): boolean;
    /** Read the numbers, which are the same object as long as the text stays the same. */
    read(text: string, config: ProcessorConfig): Numbers;
    /** Whether all sections would show the same as before, wherever their lines are. */
    isSame(numbers: Numbers, shown: Numbers): boolean;
    /** Update what a section shows. */
    update(section: HTMLElement, numbers: Numbers, preview: PreviewSections, context: ReadingModeContext): void;
}

/**
 * Keeps the numbers in previews up to date. Obsidian only renders the sections which an edit
 * has changed, but the numbers in all others can be different then.
 */
export class NumberedPreviews<Numbers> {
    private readonly previews = new WeakMap<HTMLElement, NumberedPreview<Numbers>>();

    constructor(private readonly feature: NumberedFeature<Numbers>) {}

    /** Update the preview of an element which Obsidian renders now, if that is a section of one. */
    process(context: ReadingModeContext): void {
        const { config, container, sectionInfo } = context;
        if (!container || !sectionInfo || !this.feature.isEnabled(config)) {
            return;
        }
        let preview = this.previews.get(container);
        if (!preview) {
            if (!this.feature.canBeIn(sectionInfo.text)) {
                return;
            }
            preview = new NumberedPreview(
                container, this.feature, this.feature.read(sectionInfo.text, config));
            this.previews.set(container, preview);
        }
        preview.process(context);
    }

    /** Update previews after edits for which Obsidian renders nothing, such as removing an item. */
    refresh(app: App, changedFile?: TFile): void {
        refreshPreviews(app, this.previews, changedFile);
    }
}

class NumberedPreview<Numbers> {
    /** The latest one, as all sections have the same note. */
    private context: ReadingModeContext | null = null;
    private isScheduled = false;

    constructor(
        private readonly container: HTMLElement,
        private readonly feature: NumberedFeature<Numbers>,
        /** What all sections show. */
        private shown: Numbers
    ) {}

    get sourcePath(): string | null {
        return this.context?.sourcePath ?? null;
    }

    process(context: ReadingModeContext): void {
        this.context = context;
        if (!this.isScheduled) {
            this.isScheduled = true;
            // Obsidian renders other sections of an edit in the same task.
            window.setTimeout(() => {
                this.isScheduled = false;
                this.refresh();
            });
        }
    }

    refresh(): void {
        const { context, container, feature, shown } = this;
        const text = findPreviewRenderer(context?.app, container)?.lastText;
        if (!context || typeof text !== 'string') {
            return;
        }
        const numbers = feature.read(text, context.config);
        if (numbers === shown || feature.isSame(numbers, shown)) {
            return;
        }
        const preview = PreviewSections.read(context.app, container);
        if (!preview) {
            return;
        }
        this.shown = numbers;
        for (const section of preview.sections) {
            const previousText = section.textContent;
            feature.update(section, numbers, preview, context);
            if (section.textContent !== previousText) {
                preview.markChanged(section);
            }
        }
        preview.measureChanged();
    }
}

/** Find elements which are not those of an embedded note. */
export function queryOwn(section: HTMLElement, selector: string): HTMLElement[] {
    return Array.from(section.querySelectorAll<HTMLElement>(selector))
        .filter(element => !isInEmbed(element, section));
}
