import type { ReadingModeContext } from '../../pipeline/context';

import { createDocumentLines } from '../../../shared/blocks/sourceLines';
import { markEscapedBlocks, markEscapedText, mayContainEscapedSyntax } from '../../../shared/inline/escapedTextMarks';
import { findInlineSources } from '../../../shared/document/inlineSources';
import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { getDocumentLines } from '../../utils/documentLines';
import { createDocumentCache } from '../../utils/documentCache';
import { FOOTNOTES_SELECTOR } from '../../utils/domUtils';

const INLINE_NOTE_START = '^[';

/** Get the text of all footnotes, which Obsidian shows in one section. */
const getNoteSources = createDocumentCache((text, config) =>
    findInlineSources(createDocumentLines(getDocumentLines(text)), createBlockOptions(config))
        .filter(({ text: source, isNote }) => isNote || source.includes(INLINE_NOTE_START))
        .map(({ text: source }) => source));

/** Mark what is no syntax in a section, or in a whole note which is shown at once. */
export function processEscapedText({ element, sectionInfo, shownSource, config }: ReadingModeContext): void {
    if (!sectionInfo) {
        const withoutProperties = createDocumentLines(getDocumentLines(shownSource ?? ''))
            .map(({ text }) => text).join('\n');
        markEscapedBlocks(element, withoutProperties, createBlockOptions(config));
        return;
    }
    const { text, lineStart, lineEnd } = sectionInfo;
    if (element.querySelector(`:scope > ${FOOTNOTES_SELECTOR}`)) {
        if (mayContainEscapedSyntax(text)) {
            markEscapedText(element, getNoteSources(text, config));
        }
        return;
    }
    const source = getDocumentLines(text).slice(lineStart, lineEnd + 1).join('\n');
    markEscapedBlocks(element, source, createBlockOptions(config));
}
