import type { PandocBlockContainer, PandocBlockKind, PandocBlockVisitor } from '../../../shared/blocks/blockWalker';
import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';

import { createBlockOptions } from '../../../shared/blocks/blockOptions';
import { walkPandocBlocks } from '../../../shared/blocks/blockWalker';
import { findOpenCodeFence, isFenceOpening } from '../../../shared/blocks/fencedCode';
import { createDocumentLines } from '../../../shared/blocks/sourceLines';
import { readInlineChunk } from '../../../shared/inline/inlineChunks';

const DISPLAY_MATH = '$$';
const MAY_BE_VERBATIM = /`{3}|~{3}|\$\$/;

/**
 * Find the lines of fenced code and of math, whose text can look like items but has none.
 * Indented code is not among them, as it can be an item which is not at its place yet.
 */
export function findVerbatimLines(
    lines: string[],
    settings: PandocExtendedMarkdownSettings
): ReadonlySet<number> {
    const found = new Set<number>();
    if (!lines.some(line => MAY_BE_VERBATIM.test(line))) {
        return found;
    }

    const openFence = findOpenCodeFence(lines);
    walkPandocBlocks(
        createDocumentLines(lines.slice(0, openFence)),
        createBlockOptions(settings),
        new VerbatimLineVisitor(found)
    );
    for (let index = openFence; index < lines.length; index++) {
        found.add(index);
    }
    return found;
}

class VerbatimLineVisitor implements PandocBlockVisitor {
    constructor(private readonly found: Set<number>) {}

    onBlock(container: PandocBlockContainer, start: number, end: number, kind: PandocBlockKind): void {
        if (kind === 'code' && isFenceOpening(container.texts[start])) {
            this.add(container, start, end);
        }
    }

    onInlines(container: PandocBlockContainer, start: number, end: number): void {
        const text = container.texts.slice(start, end + 1).join('\n');
        if (!text.includes(DISPLAY_MATH)) {
            return;
        }
        let line = start;
        for (let offset = 0; offset < text.length;) {
            const chunk = readInlineChunk(text, offset);
            const chunkEnd = chunk?.end ?? offset + 1;
            const lastLine = line + countLineBreaks(text.slice(offset, chunkEnd));
            if (chunk?.kind === 'math') {
                // What the math starts on can be an item.
                this.add(container, line + 1, lastLine);
            }
            line = lastLine;
            offset = chunkEnd;
        }
    }

    private add({ lines }: PandocBlockContainer, start: number, end: number): void {
        for (let index = start; index <= end; index++) {
            this.found.add(lines[index].line);
        }
    }
}

function countLineBreaks(text: string): number {
    return text.split('\n').length - 1;
}
