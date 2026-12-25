/** A match from `start` to before `end`. */
export interface TextMatch {
    start: number;
    end: number;
}

interface KnownMatch {
    from: number;
    match: TextMatch | null;
}

/**
 * Finds what comes next in one text. A corrupted text can have thousands of openings
 * without an end, so the latest answer for each pattern is kept: it is also that for
 * all offsets up to the match, and the time for all searches grows with the text only.
 */
export class TextSearch {
    private readonly known = new Map<string | RegExp, KnownMatch>();

    constructor(readonly text: string) {}

    /**
     * Find the first match which starts at or after an offset.
     * @param pattern A text, or an expression with the flag `g`, which must be a constant
     */
    find(pattern: string | RegExp, from: number): TextMatch | null {
        const known = this.known.get(pattern);
        if (known && from >= known.from && (!known.match || from <= known.match.start)) {
            return known.match;
        }
        const match = typeof pattern === 'string'
            ? this.findText(pattern, from)
            : this.findExpression(pattern, from);
        this.known.set(pattern, { from, match });
        return match;
    }

    private findText(pattern: string, from: number): TextMatch | null {
        const start = this.text.indexOf(pattern, from);
        return start < 0 ? null : { start, end: start + pattern.length };
    }

    private findExpression(pattern: RegExp, from: number): TextMatch | null {
        pattern.lastIndex = from;
        const match = pattern.exec(this.text);
        return match && { start: match.index, end: match.index + match[0].length };
    }
}

/** Get the index of the first number which is at least `value`, in ascending numbers. */
export function findFirstIndex(numbers: readonly number[], value: number): number {
    let low = 0;
    let high = numbers.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (numbers[middle] < value) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}

/** Get where each line of a text starts. */
export function getLineOffsets(text: string): number[] {
    const offsets = [0];
    for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', end + 1)) {
        offsets.push(end + 1);
    }
    return offsets;
}
