import type { PandocExtendedMarkdownSettings } from '../../../core/settings';

import { walkPandocBlocks } from '../../../shared/tables/blockWalker';
import { createDocumentLines } from '../../../shared/tables/documentTables';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { parsePandocListMarker } from '../../../shared/utils/pandocListMarkers';
import { createTableOptions } from '../../../shared/utils/tableOptions';

/** The one-based numbers of lines in definition lists. A line can be several of these. */
export interface DefinitionLines {
    /** Lines with a term, with the columns before it. */
    terms: Map<number, number>;
    /** Lines with the marker of a definition. */
    markers: Set<number>;
    /** Lines with text in a definition. */
    content: Set<number>;
}

export function readDefinitionLines(
    lines: readonly string[],
    settings: PandocExtendedMarkdownSettings
): DefinitionLines {
    const found: DefinitionLines = { terms: new Map(), markers: new Set(), content: new Set() };
    if (!isSyntaxFeatureEnabled(settings, 'enableDefinitionLists') ||
        !lines.some(line => /^\s*[:~]\s/.test(line))) {
        return found;
    }
    walkPandocBlocks(createDocumentLines(lines), createTableOptions(settings), {
        onBlock({ lines: blockLines }, start, _end, kind) {
            if (kind === 'definition') {
                found.terms.set(blockLines[start].line + 1, blockLines[start].offset);
            }
        },
        onListItem({ lines: blockLines, texts }, start) {
            if (parsePandocListMarker(texts[start], false)?.kind === 'definition') {
                found.markers.add(blockLines[start].line + 1);
            }
        },
        onInlines({ inDefinition, lines: blockLines }, start, end) {
            if (inDefinition) {
                blockLines.slice(start, end + 1).forEach(({ line }) => found.content.add(line + 1));
            }
        }
    });
    return found;
}
