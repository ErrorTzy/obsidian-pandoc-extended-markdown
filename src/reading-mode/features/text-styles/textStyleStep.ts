import type { ReadingModeContext } from '../../pipeline/context';
import type { SourceSpan } from './sourceSpans';

import { createFragmentLines } from '../../../shared/blocks/sourceLines';
import { ProcessorConfig } from '../../../shared/types/processorConfig';
import { styleRenderedContent } from '../../../shared/textStyles/renderedTextStyles';
import { getEnabledTextStyles } from '../../../shared/textStyles/textStyles';
import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { FOOTNOTES_SELECTOR } from '../../utils/domUtils';
import { findSourceSpans, getSourceSpans, matchSourceSpans } from './sourceSpans';
import { joinUnderlinedText, styleHtmlSpans } from './styledElements';

/** Style the text of a section, or of a whole note which is shown at once. */
export function processTextStyles(context: ReadingModeContext): void {
    const { element, sectionInfo, shownSource, config } = context;
    if (getEnabledTextStyles(config).length === 0) {
        return;
    }
    if (sectionInfo) {
        const { text, lineStart, lineEnd } = sectionInfo;
        const isFootnotes = element.querySelector(`:scope > ${FOOTNOTES_SELECTOR}`) !== null;
        styleContent(element, config, () => getSourceSpans(text, config).filter(({ line, isNote }) =>
            isNote === isFootnotes && (isNote || (line >= lineStart && line <= lineEnd))));
    } else {
        styleContent(element, config, shownSource === undefined
            ? undefined
            : () => getSourceSpans(shownSource, config));
    }
}

/** Style the text of a cell or footnote, which was rendered from the given source. */
export function styleContentOfSource(
    element: HTMLElement,
    source: string,
    config: ProcessorConfig
): void {
    styleContent(element, config, () => findSourceSpans(createFragmentLines(source.split('\n')), config));
}

function styleContent(
    element: HTMLElement,
    config: ProcessorConfig,
    getSpans?: () => SourceSpan[]
): void {
    const styles = getEnabledTextStyles(config);
    styleHtmlSpans(element, styles);
    styleRenderedContent(element, styles, {
        resolve: getSpans && (rendered => {
            const spans = getSpans();
            // Obsidian shows footnotes at the end, wherever they are in the source.
            return matchSourceSpans(rendered, [
                ...spans.filter(({ isNote }) => !isNote),
                ...spans.filter(({ isNote }) => isNote)
            ]);
        }),
        // The title of a fenced div is an attribute, which Pandoc keeps as it is.
        isMarkupLine: createBlockOptions(config).isFencedDivOpening
    });
    joinUnderlinedText(element);
}
