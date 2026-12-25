import type { SectionInfo } from '../../shared/types/obsidian-extended';
import type { NumberedExample } from '../../shared/document/documentExamples';
import type { InlineSyntax } from './inline/inlineReplacement';

import { showLabelItems } from '../features/custom-labels/labelItems';
import { labelReferences } from '../features/custom-labels/labelReferences';
import { SourceNumbering } from '../features/example-lists/exampleNumbering';
import { exampleReferences } from '../features/example-lists/exampleReferences';
import { showRenderedLists } from '../features/extended-lists/renderedLists';
import { showFencedDivs } from '../features/fenced-divs/fencedDivs';
import { divReferences } from '../features/fenced-divs/divReferences';
import { smartDashes } from '../features/smart-dashes/smartDashes';
import { subscripts, superscripts } from '../features/super-sub/scripts';
import { processEscapedText } from '../features/text-styles/escapedTextStep';
import { processTextStyles, styleContentOfSource } from '../features/text-styles/textStyleStep';
import { processFragmentMarkers, processListMarkers } from '../features/unordered-lists/markerPreviews';
import { ReadingModeContext, createReadingModeContext } from './context';
import { replaceInlineSyntax } from './inline/inlineReplacement';

/** Changes an element. Each step checks on its own whether its feature is enabled. */
type ElementStep = (context: ReadingModeContext) => void;
/** Changes what was rendered from a part of the source. */
type PartProcessor = (element: HTMLElement, source: string) => void;

/** Of two which could begin at the same character, the first one does. */
const INLINE_SYNTAX: readonly InlineSyntax[] = [
    exampleReferences,
    divReferences,
    superscripts,
    subscripts,
    smartDashes,
    labelReferences
];

const showInlineSyntax: ElementStep = context => replaceInlineSyntax(context, INLINE_SYNTAX);

/**
 * What is done with an element after Obsidian has rendered it, in this order. What the plugin
 * renders from the source on its own goes through a `PartProcessor` instead.
 */
const ELEMENT_STEPS: readonly ElementStep[] = [
    // The others do not read characters after a backslash as syntax.
    processEscapedText,
    processListMarkers,
    // Those of a section only take its content after all steps, once Obsidian's pass is over.
    showFencedDivs,
    showRenderedLists,
    // The labels which are left are references.
    showLabelItems,
    showInlineSyntax,
    // The others look for syntax in single text nodes, so brackets have to be text until here.
    processTextStyles
];

/** Process an element, whose source may have changed since its context was created. */
export function processElement(context: ReadingModeContext, sectionInfo = context.sectionInfo): void {
    const current = isSameSection(context.sectionInfo, sectionInfo)
        ? context
        : createReadingModeContext(
            context.app, context.element, context.postProcessorContext, context.config, sectionInfo);
    ELEMENT_STEPS.forEach(step => step(current));
}

function isSameSection(section: SectionInfo | null, other: SectionInfo | null): boolean {
    return section === other || (section?.text === other?.text &&
        section?.lineStart === other?.lineStart && section?.lineEnd === other?.lineEnd);
}

/**
 * Create a processor for the cells of a table, which are not lines of the note. Their examples are
 * found by their text, among those of the table if they are known.
 */
export function createCellProcessor(
    context: ReadingModeContext,
    ownExamples?: readonly NumberedExample[]
): PartProcessor {
    return createPartProcessor(context, [showRenderedLists, showLabelItems, showInlineSyntax], ownExamples);
}

/** Create a processor for text whose lists are known already, so that others are just text. */
export function createTextProcessor(context: ReadingModeContext): PartProcessor {
    return createPartProcessor(context, [showLabelItems, showInlineSyntax]);
}

function createPartProcessor(
    context: ReadingModeContext,
    steps: readonly ElementStep[],
    ownExamples?: readonly NumberedExample[]
): PartProcessor {
    const { config, examples } = context;
    const partContext: ReadingModeContext = {
        ...context,
        examples: examples instanceof SourceNumbering ? examples.forPart(ownExamples) : examples,
        sectionInfo: null,
        shownSource: undefined
    };
    return (element, source) => {
        steps.forEach(step => step({ ...partContext, element }));
        processFragmentMarkers(element, source, config);
        styleContentOfSource(element, source, config);
    };
}
