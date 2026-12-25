/** Finds the paragraphs and other inline text in the source of a document. */
import type { PandocBlockContainer, PandocBlockOptions } from '../tables/blockWalker';

import { walkPandocBlocks } from '../tables/blockWalker';
import { createDocumentLines } from '../tables/documentTables';

export interface InlineSource {
    text: string;
    /** The document line of each line of the text. */
    lines: number[];
    /** Whether the text belongs to a footnote, which Obsidian shows at the end. */
    isNote: boolean;
}

/** Find the inline text for which a condition holds, in the order of the source. */
export function findInlineSources(
    text: string,
    options: PandocBlockOptions,
    isNeeded: (source: string) => boolean = () => true
): InlineSource[] {
    const sources: InlineSource[] = [];
    const addSource = (
        { texts, lines, note }: PandocBlockContainer,
        start: number,
        end: number
    ): void => {
        const source = texts.slice(start, end + 1).join('\n');
        if (isNeeded(source)) {
            sources.push({
                text: source,
                lines: lines.slice(start, end + 1).map(({ line }) => line),
                isNote: note !== null
            });
        }
    };
    walkPandocBlocks(createDocumentLines(text.split('\n')), options, {
        onInlines: addSource,
        onHtml: addSource
    });
    return sources.sort((left, right) => left.lines[0] - right.lines[0]);
}
