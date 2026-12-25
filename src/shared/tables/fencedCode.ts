import { LineSearch } from '../utils/lineSearch';

/** The info string after backticks has no other ones, as they would be inline code. */
const FENCE_OPENING = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSING = /^ {0,3}(`+|~+)[ \t]*$/;

export function isFenceOpening(line: string): boolean {
    return FENCE_OPENING.test(line);
}

/** Get the last line of the fenced code which starts at `index`, or null if nothing closes it. */
export function getFencedCodeEnd(lines: readonly string[], index: number): number | null {
    const opening = lines[index].match(FENCE_OPENING)?.[1];
    if (!opening) {
        return null;
    }
    const closing = LineSearch.of(lines).find(`fenced code ${opening}`, index + 1, (_, line) =>
        lines[line].match(FENCE_CLOSING)?.[1].startsWith(opening) === true);
    return closing < 0 ? null : closing;
}
