import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { DocumentExamples } from '../../../shared/utils/exampleNumbers';
import type { ReadingModeContext } from '../../pipeline/types';
import type { PreviewSections } from '../../utils/previewSections';
import type { ExampleItem } from './exampleNumbering';

import { CSS_CLASSES } from '../../../core/constants';

import { ExampleReferenceInlineProcessor } from '../../pipeline/inline/exampleReferenceInlineProcessor';
import { processInlineTextNodes } from '../../pipeline/inline/textReplacementEngine';
import { NumberedPreviews, queryOwn } from '../../utils/numberedPreview';
import { getShownExample, showExampleNumber } from './exampleItems';
import { SourceNumbering, createExampleContext, readDocumentExamples } from './exampleNumbering';
import { updateExampleReferences } from './exampleReferences';

const previews = new NumberedPreviews<DocumentExamples>({
    canBeIn: text => text.includes('(@'),
    read: readDocumentExamples,
    isSame: hasSameExamples,
    update: updateSection
});

/** Keep the examples of a preview up to date, now that Obsidian renders one of its sections. */
export function processExampleSection(context: ReadingModeContext): void {
    const { containerEl } = context.postProcessorContext as ExtendedPostProcessorContext;
    if (containerEl && context.sectionInfo && context.config.enableExampleLists !== false) {
        previews.process(context, containerEl);
    }
}

/** Update examples after edits for which Obsidian renders nothing, such as removing one. */
export function refreshExamplePreviews(app: App, changedFile?: TFile): void {
    previews.refresh(app, changedFile);
}

function updateSection(
    section: HTMLElement,
    examples: DocumentExamples,
    preview: PreviewSections,
    { config, ...context }: ReadingModeContext
): void {
    const exampleContext = createExampleContext(SourceNumbering.ofDocument(examples), config);
    updateNumbers(section, examples, preview);
    updateExampleReferences(
        queryOwn(section, `.${CSS_CLASSES.EXAMPLE_REF}`), exampleContext.renderContext);
    // References to new labels are still text.
    if (section.textContent?.includes('(@')) {
        processInlineTextNodes(
            section,
            { ...context, config, ...exampleContext, element: section },
            [new ExampleReferenceInlineProcessor()]
        );
    }
}

function updateNumbers(section: HTMLElement, examples: DocumentExamples, preview: PreviewSections): void {
    /** For examples in tables or definitions, whose lines are not known. */
    const numberings = new Map<number, SourceNumbering>();
    const findNumber = (example: ExampleItem, lineStart: number): number | undefined => {
        if (example.line !== undefined) {
            return examples.getAt(lineStart + example.line)?.number;
        }
        const numbering = numberings.get(lineStart) ?? new SourceNumbering({
            document: examples,
            own: examples.all.filter(({ line }) => line >= lineStart)
        });
        numberings.set(lineStart, numbering);
        return numbering.takeNumber(example);
    };
    queryOwn(section, '[data-example-number]').forEach(element => {
        const example = getShownExample(element);
        // A fenced div shows the content of other sections.
        const source = example && preview.getSection(element);
        const position = source && preview.getPosition(source);
        const number = position && findNumber(example, position.lineStart);
        if (number) {
            showExampleNumber(element, number);
        }
    });
}

/** Whether all examples have the same numbers as before, wherever their lines are. */
function hasSameExamples(examples: DocumentExamples, others: DocumentExamples): boolean {
    return examples.all.length === others.all.length &&
        examples.all.every(({ label, content, number }, index) => {
            const other = others.all[index];
            return label === other.label && content === other.content && number === other.number;
        });
}
