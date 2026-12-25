import type { App, TFile } from 'obsidian';

import type { ExtendedPostProcessorContext } from '../../../shared/types/obsidian-extended';
import type { DocumentExamples } from '../../../shared/document/documentExamples';
import type { ReadingModeContext } from '../../pipeline/context';
import type { PreviewSections } from '../../utils/previewSections';
import type { ExampleItem } from './exampleNumbering';

import { CSS_CLASSES } from '../../../core/constants';

import { replaceInlineSyntax } from '../../pipeline/inline/inlineReplacement';
import { NumberedPreviews, queryOwn } from '../../utils/numberedPreview';
import { getShownExample, showExampleNumber } from './exampleItems';
import { SourceNumbering, readDocumentExamples } from './exampleNumbering';
import { exampleReferences, updateExampleReferences } from './exampleReferences';

const previews = new NumberedPreviews<DocumentExamples>({
    canBeIn: text => text.includes('(@'),
    read: readDocumentExamples,
    isSame: hasSameExamples,
    update: updateSection
});

/** Keep the examples of a preview up to date, now that Obsidian renders one of its sections. */
export function processExampleSection(context: ReadingModeContext): void {
    const { containerEl } = context.postProcessorContext as ExtendedPostProcessorContext;
    if (containerEl && context.sectionInfo && context.config.enableExampleLists) {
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
    context: ReadingModeContext
): void {
    const numbering = SourceNumbering.ofDocument(examples);
    updateNumbers(section, examples, preview);
    updateExampleReferences(queryOwn(section, `.${CSS_CLASSES.EXAMPLE_REF}`), numbering);
    // References to new labels are still text.
    if (section.textContent?.includes('@')) {
        replaceInlineSyntax({ ...context, examples: numbering, element: section }, [exampleReferences]);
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
