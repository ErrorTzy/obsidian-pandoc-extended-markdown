/** Finds blocks which are shown as a whole, along with everything in them. */
import type { PandocBlockContainer } from '../blocks/blockWalker';

/** A fenced div which is in no other one of the same container, by the indexes of lines there. */
export interface OuterDiv {
    container: PandocBlockContainer;
    start: number;
    /** Its closing fence, or the last line of the container if it has none. */
    end: number;
    /** The first line after its content. */
    contentEnd: number;
}

/** Collects the outermost fenced divs of each container which `walkPandocBlocks()` finds. */
export class OuterDivFinder {
    readonly divs: OuterDiv[] = [];
    private readonly openDivs = new Map<PandocBlockContainer, OuterDiv>();

    addFence(container: PandocBlockContainer, index: number, isOpening: boolean): void {
        if (isOpening && container.openDivCount === 0) {
            const { length } = container.lines;
            const div = { container, start: index, end: length - 1, contentEnd: length };
            this.openDivs.set(container, div);
            this.divs.push(div);
        } else if (!isOpening && container.openDivCount === 1) {
            const div = this.openDivs.get(container);
            if (div) {
                div.end = index;
                div.contentEnd = index;
            }
        }
    }
}

/** Get the text between the fences of a div. */
export function getDivContent({ container, start, contentEnd }: OuterDiv): string {
    return container.texts.slice(start + 1, contentEnd).join('\n');
}

/** The lines of a block, both of which it includes. */
export interface BlockLines {
    lineStart: number;
    lineEnd: number;
    /** Columns of container markup or indentation before the block. */
    offset: number;
}

/** Get the blocks which are not in another one, in the order of their lines. */
export function findOuterBlocks<T extends BlockLines>(
    blocks: readonly T[],
    onInnerBlock?: (outer: T, inner: T) => void
): T[] {
    const found: T[] = [];
    [...blocks]
        // Of the blocks which start together, the outer one has less markup before it, or is longer.
        .sort((left, right) => left.lineStart - right.lineStart ||
            left.offset - right.offset || right.lineEnd - left.lineEnd)
        .forEach(block => {
            const last = found[found.length - 1];
            if (last && block.lineStart <= last.lineEnd) {
                onInnerBlock?.(last, block);
            } else {
                found.push(block);
            }
        });
    return found;
}
