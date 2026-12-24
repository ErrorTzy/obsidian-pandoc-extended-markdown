import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { DocumentExamples } from '../../../shared/utils/exampleNumbers';
import type { ReadingModeContext } from '../../pipeline/types';
import type { ExampleItem } from './exampleNumbering';

import { CSS_CLASSES } from '../../../core/constants';

import { ExampleReferenceInlineProcessor } from '../../pipeline/inline/exampleReferenceInlineProcessor';
import { processInlineTextNodes } from '../../pipeline/inline/textReplacementEngine';
import { refreshPreviews } from '../../utils/previewRefresh';
import { PreviewSections, findPreviewRenderer } from '../../utils/previewSections';
import { isInEmbed } from '../../utils/sectionContent';
import { getShownExample, showExampleNumber } from './exampleItems';
import { SourceNumbering, createExampleContext, readDocumentExamples } from './exampleNumbering';
import { updateExampleReferences } from './exampleReferences';

const previews = new WeakMap<HTMLElement, ExamplePreview>();

/** Keep the examples of a preview up to date, now that Obsidian renders one of its sections. */
export function processExampleSection(context: ReadingModeContext): void {
    const { containerEl } = context.postProcessorContext as ExtendedPostProcessorContext;
    const { config, sectionInfo } = context;
    if (!containerEl || !sectionInfo || config.enableExampleLists === false) {
        return;
    }
    let preview = previews.get(containerEl);
    if (!preview) {
        if (!sectionInfo.text.includes('(@')) {
            return;
        }
        preview = new ExamplePreview(containerEl, readDocumentExamples(sectionInfo.text, config));
        previews.set(containerEl, preview);
    }
    preview.process(context);
}

/** Update examples after edits for which Obsidian renders nothing, such as removing one. */
export function refreshExamplePreviews(app: App, changedFile?: TFile): void {
    refreshPreviews(app, previews, changedFile);
}

/**
 * The examples of a preview. Obsidian only renders the sections which an edit has changed, but
 * the numbers in all others can be different then.
 */
class ExamplePreview {
    /** The latest one, as all sections have the same note. */
    private context: ReadingModeContext | null = null;
    private isScheduled = false;

    constructor(
        private readonly container: HTMLElement,
        /** The examples whose numbers all sections show. */
        private shown: DocumentExamples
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
        const { context, container, shown } = this;
        const text = findPreviewRenderer(context?.app as App | undefined, container)?.lastText;
        if (!context || typeof text !== 'string') {
            return;
        }
        const examples = readDocumentExamples(text, context.config);
        if (hasSameExamples(examples, shown)) {
            return;
        }
        const preview = PreviewSections.read(context.app, container);
        if (preview) {
            this.shown = examples;
            this.update(context, preview, examples.all.some(({ label }) =>
                label && !shown.getLabeled(label)));
        }
    }

    private update(
        { config, ...context }: ReadingModeContext,
        preview: PreviewSections,
        hasNewLabels: boolean
    ): void {
        const exampleContext = createExampleContext(SourceNumbering.ofDocument(this.shown), config);
        for (const section of preview.sections) {
            const previousText = section.textContent ?? '';
            this.updateNumbers(section, preview);
            updateExampleReferences(
                queryOwn(section, `.${CSS_CLASSES.EXAMPLE_REF}`), exampleContext.renderContext);
            if (hasNewLabels && previousText.includes('(@')) {
                processInlineTextNodes(
                    section,
                    { ...context, config, ...exampleContext, element: section },
                    [new ExampleReferenceInlineProcessor()]
                );
            }
            if (section.textContent !== previousText) {
                preview.markChanged(section);
            }
        }
        preview.measureChanged();
    }

    private updateNumbers(section: HTMLElement, preview: PreviewSections): void {
        /** For examples in tables or definitions, whose lines are not known. */
        const numberings = new Map<number, SourceNumbering>();
        const findNumber = (example: ExampleItem, lineStart: number): number | undefined => {
            if (example.line !== undefined) {
                return this.shown.getAt(lineStart + example.line)?.number;
            }
            const numbering = numberings.get(lineStart) ?? new SourceNumbering({
                document: this.shown,
                own: this.shown.all.filter(({ line }) => line >= lineStart)
            });
            numberings.set(lineStart, numbering);
            return numbering.takeNumber(example);
        };
        queryOwn(section, '[data-example-number]').forEach(element => {
            const example = getShownExample(element);
            // A fenced div shows the content of other sections.
            const source = preview.getSection(element);
            const position = source && preview.getPosition(source);
            const number = example && position && findNumber(example, position.lineStart);
            if (number) {
                showExampleNumber(element, number);
            }
        });
    }
}

/** Whether all examples have the same numbers as before, wherever their lines are. */
function hasSameExamples(examples: DocumentExamples, others: DocumentExamples): boolean {
    return examples === others || (examples.all.length === others.all.length &&
        examples.all.every(({ label, content, number }, index) => {
            const other = others.all[index];
            return label === other.label && content === other.content && number === other.number;
        }));
}

/** Find elements which are not those of an embedded note. */
function queryOwn(section: HTMLElement, selector: string): HTMLElement[] {
    return Array.from(section.querySelectorAll<HTMLElement>(selector))
        .filter(element => !isInEmbed(element, section));
}
