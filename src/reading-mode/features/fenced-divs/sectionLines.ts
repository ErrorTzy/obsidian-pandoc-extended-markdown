interface VisibleLine {
    index: number;
    /** The text after the markers of quotes and list items. */
    text: string;
    /** Whether a comment before the line has a fence. */
    isAfterHiddenFence: boolean;
}

const FENCE = /^\s*:{3,}/;
const CLOSING_FENCE = /^\s*:{3,}\s*$/;
const WORDS = /[\p{L}\p{N}]+/gu;
const CONTAINER_MARKERS = /^(?:\s|>|[-+*]\s|(?:\d+|[A-Za-z#@])[.)]\s)*(?=:{3})/;

/** Whether a text looks like a fence, which it may not be to Pandoc. */
export function isFenceText(text: string): boolean {
    return FENCE.test(text);
}

/**
 * The lines of a section in the source, to find those of rendered text. Obsidian shows most of
 * them as they are, but hides comments, and math can have several lines without any text.
 */
export class SectionLines {
    private readonly visibleLines: readonly VisibleLine[];
    private readonly hasHiddenFences: boolean;
    /** How many of the visible lines were found, at least up to the last fence. */
    private foundCount = 0;

    constructor(documentLines: readonly string[], startLine: number, endLine: number) {
        this.visibleLines = getVisibleLines(documentLines, startLine, endLine);
        this.hasHiddenFences = this.visibleLines.some(({ isAfterHiddenFence }) => isAfterHiddenFence);
    }

    /** Find the lines of all text of a section. Only those of fences are certain, or none. */
    findAll(texts: readonly string[]): (number | null)[] {
        const shown = texts.filter(text => text.trim() !== '');
        const hasSameLines = this.foundCount === 0 && shown.length === this.visibleLines.length &&
            shown.every((text, index) => isFenceText(text) === isFenceText(this.visibleLines[index].text));
        if (!hasSameLines) {
            return texts.map(text =>
                isFenceText(text) ? this.findFence(text) : this.findLineAfterHiddenFence(text));
        }
        this.foundCount = this.visibleLines.length;
        let index = 0;
        return texts.map(text => text.trim() === '' ? null : this.visibleLines[index++].index);
    }

    /** Find the line of a text if a fence before it is not shown, and no other one comes first. */
    findLineAfterHiddenFence(text: string): number | null {
        const words = text.match(WORDS);
        if (!words || !this.hasHiddenFences) {
            return null;
        }
        for (let next = this.foundCount; next < this.visibleLines.length; next++) {
            const { index, isAfterHiddenFence, text: sourceText } = this.visibleLines[next];
            const sourceWords = isAfterHiddenFence ? sourceText.match(WORDS) : null;
            if (sourceWords && words.every(word => sourceWords.includes(word))) {
                this.foundCount = next + 1;
                return index;
            }
            if (isAfterHiddenFence || isFenceText(sourceText)) {
                return null;
            }
        }
        return null;
    }

    /** Find the next line which looks like a fence, and either opens or closes a div like it. */
    findFence(text: string): number | null {
        const isClosing = isClosingFenceText(text);
        const next = this.visibleLines.findIndex((line, index) => index >= this.foundCount &&
            isFenceText(line.text) && isClosingFenceText(line.text) === isClosing);
        if (next < 0) {
            return null;
        }
        this.foundCount = next + 1;
        return this.visibleLines[next].index;
    }
}

function getVisibleLines(
    documentLines: readonly string[],
    startLine: number,
    endLine: number
): VisibleLine[] {
    const lines: VisibleLine[] = [];
    let isInComment = false;
    let isAfterHiddenFence = false;
    for (let index = startLine; index <= endLine; index++) {
        // Every other part is between the delimiters of a comment.
        const parts = (documentLines[index] ?? '').split('%%');
        const text = parts.filter((_, part) => (part % 2 === 1) === isInComment).join('');
        isInComment = isInComment === (parts.length % 2 === 1);
        if (text.trim() !== '') {
            lines.push({ index, text: text.replace(CONTAINER_MARKERS, ''), isAfterHiddenFence });
            isAfterHiddenFence = false;
        } else {
            isAfterHiddenFence ||= isFenceText(documentLines[index] ?? '');
        }
    }
    return lines;
}

function isClosingFenceText(text: string): boolean {
    return CLOSING_FENCE.test(text);
}
