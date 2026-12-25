import type { ReadingModeContext } from '../../pipeline/context';

import { createDocumentLines } from '../../../shared/document/documentTables';
import { markEscapedBlocks, markEscapedText, mayContainEscapedSyntax } from '../../../shared/textStyles/escapedText';
import { findInlineSources } from '../../../shared/textStyles/inlineSources';
import { createTableOptions } from '../../../shared/blocks/blockOptions';
import { getDocumentLines } from '../../utils/documentLines';
import { createDocumentCache } from '../../utils/documentCache';

const FOOTNOTES = ':scope > section.footnotes';
const INLINE_NOTE_START = '^[';

/** Get the text of all footnotes, which Obsidian shows in one section. */
const getNoteSources = createDocumentCache((text, config) =>
    findInlineSources(createDocumentLines(getDocumentLines(text)), createTableOptions(config))
        .filter(({ text: source, isNote }) => isNote || source.includes(INLINE_NOTE_START))
        .map(({ text: source }) => source));

/** Mark what is no syntax in a section, or in a whole note which is shown at once. */
export function processEscapedText({ element, sectionInfo, shownSource, config }: ReadingModeContext): void {
    if (!sectionInfo) {
        const withoutProperties = createDocumentLines(getDocumentLines(shownSource ?? ''))
            .map(({ text }) => text).join('\n');
        markEscapedBlocks(element, withoutProperties, createTableOptions(config));
        return;
    }
    const { text, lineStart, lineEnd } = sectionInfo;
    if (element.querySelector(FOOTNOTES)) {
        if (mayContainEscapedSyntax(text)) {
            markEscapedText(element, getNoteSources(text, config));
        }
        return;
    }
    const source = getDocumentLines(text).slice(lineStart, lineEnd + 1).join('\n');
    markEscapedBlocks(element, source, createTableOptions(config));
}
