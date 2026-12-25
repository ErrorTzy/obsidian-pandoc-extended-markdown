/** Finds the paragraphs and other inline text in the source of a document. */
import type { PandocBlockContainer, PandocBlockOptions, PandocContainerLine } from '../tables/blockWalker';

import { walkPandocBlocks } from '../tables/blockWalker';

export interface InlineSource {
    text: string;
    /** The document line of each line of the text. */
    lines: number[];
    /** Whether the text belongs to a footnote, which Obsidian shows at the end. */
    isNote: boolean;
}

/** Find the inline text for which a condition holds, in the order of the source. */
export function findInlineSources(
    lines: PandocContainerLine[],
    options: PandocBlockOptions,
    isNeeded: (source: string) => boolean = () => true
): InlineSource[] {
    const sources: InlineSource[] = [];
    const addSource = (
        container: PandocBlockContainer,
        start: number,
        end: number
    ): void => {
        const source = container.texts.slice(start, end + 1).join('\n');
        if (isNeeded(source)) {
            sources.push({
                text: source,
                lines: container.lines.slice(start, end + 1).map(({ line }) => line),
                isNote: container.note !== null
            });
        }
    };
    walkPandocBlocks(lines, options, {
        onInlines: addSource,
        onHtml: addSource
    });
    return sources.sort((left, right) => left.lines[0] - right.lines[0]);
}
