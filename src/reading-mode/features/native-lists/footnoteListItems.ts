import type { ListCorrection, ListDocument } from './listCorrections';

import { projectPandocFootnoteBodies } from '../../../shared/utils/pandocFootnoteBodies';
import { getIndentColumns } from '../../../shared/utils/orderedListMarkers';
import { moveListItem } from './nativeListDom';
import { getRenderableNativeListLineIndices, parseNativeListLine, stripBlockQuotePrefix } from './sourceLine';

/**
 * Find items after the text of a footnote without a blank line, or less indentation than the
 * footnote needs in Obsidian. For Pandoc, they belong to it.
 */
export function findFootnoteListItems({ lines }: ListDocument): ListCorrection[] {
    return projectPandocFootnoteBodies(lines).footnoteBodies.flatMap(({ lines: bodyLines, sourceIndices }) =>
        Array.from(getRenderableNativeListLineIndices(bodyLines)).flatMap(bodyLine => {
            const line = sourceIndices[bodyLine];
            const parsed = parseNativeListLine(bodyLines[bodyLine]);
            if (!parsed || bodyLine === 0 || getIndent(lines[line]) >= 4) {
                return [];
            }
            return [{
                startLine: sourceIndices[0],
                endLine: line,
                find: ({ items, preview }) => {
                    const footnote = items.getFootnote(sourceIndices[0]);
                    const item = items.getItem(line, parsed.kind);
                    return item && footnote && !footnote.contains(item)
                        ? { apply: () => moveListItem(item, footnote, preview) }
                        : null;
                }
            }];
        }));
}

function getIndent(line: string): number {
    return getIndentColumns(stripBlockQuotePrefix(line).match(/^[ \t]*/)?.[0] ?? '');
}
