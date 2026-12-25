/**
 * Searches the lines after a block's opening for its end. Scanners ask this at nearly
 * every line, and a corrupted or long document can have thousands of openings without
 * an end, so everything that a search has learned is kept for the next one.
 */
import { getEnvironmentEnd, getEnvironmentEnds } from './texEnvironments';

export interface LinePosition {
    line: number;
    offset: number;
}

export interface BracketSyntax {
    opening: string;
    closing: string;
    /** Whether `%` hides the rest of a line, as in TeX. */
    hasComments?: boolean;
}

interface FoundLine {
    from: number;
    found: number;
}

const BLANK_LINE = /^[ \t]*$/;
const searches = new WeakMap<readonly string[], LineSearch>();

export class LineSearch {
    private readonly foundLines = new Map<string, FoundLine>();
    private readonly bracketDepths = new Map<string, BracketDepths>();
    private lastEnvironmentEnds: Map<string, number> | null = null;

    private constructor(private readonly lines: readonly string[]) {}

    /**
     * Get the search which all scanners of these lines share. Lines may change once a
     * scanner has reached them, but not before.
     */
    static of(lines: readonly string[]): LineSearch {
        let search = searches.get(lines);
        if (!search) {
            search = new LineSearch(lines);
            searches.set(lines, search);
        }
        return search;
    }

    /**
     * Find the first line at or after `from` which matches, or -1.
     * @param key Identifies the condition, which must be the same for every call with it
     */
    find(
        key: string,
        from: number,
        matches: (text: string, line: number) => boolean
    ): number {
        const known = this.foundLines.get(key);
        if (known && from >= known.from && (known.found < 0 || from <= known.found)) {
            return known.found;
        }
        const knownFrom = known && from < known.from ? known.from : this.lines.length;
        let found = known && from < known.from ? known.found : -1;
        for (let line = from; line < knownFrom; line++) {
            if (matches(this.lines[line], line)) {
                found = line;
                break;
            }
        }
        this.foundLines.set(key, { from, found });
        return found;
    }

    findText(text: string, from: number, ignoreCase = false): number {
        const expected = ignoreCase ? text.toLowerCase() : text;
        return this.find(`text ${ignoreCase} ${expected}`, from, line =>
            (ignoreCase ? line.toLowerCase() : line).includes(expected));
    }

    /** Find the first blank line at or after `from`, or the end of the lines. */
    findBlank(from: number): number {
        const found = this.find('blank', from, line => BLANK_LINE.test(line));
        return found < 0 ? this.lines.length : found;
    }

    /**
     * Find the line with `\end{name}`, or -1. Most environments end soon, so the ends of
     * all are only listed once one is missing, as thousands of others can be too.
     */
    findEnvironmentEnd(name: string, from: number): number {
        if (this.lastEnvironmentEnds && (this.lastEnvironmentEnds.get(name) ?? -1) < from) {
            return -1;
        }
        const found = this.findText(getEnvironmentEnd(name), from);
        if (found < 0) {
            this.lastEnvironmentEnds ??= this.getLastEnvironmentEnds();
        }
        return found;
    }

    /**
     * Find the position after the bracket which closes the one at `start`.
     * @param end The line which ends the search
     */
    findBracketEnd(
        start: LinePosition,
        syntax: BracketSyntax,
        end = this.lines.length
    ): LinePosition | null {
        const first = readBrackets(this.lines[start.line], start.offset, 0, syntax);
        if (first.end !== null) {
            return { line: start.line, offset: first.end };
        }
        const depths = this.getBracketDepths(syntax);
        const line = depths.findClosingLine(start.line + 1, first.depth);
        if (line < 0 || line >= end) {
            return null;
        }
        const depth = first.depth + depths.getChange(start.line + 1, line);
        const offset = readBrackets(this.lines[line], 0, depth, syntax).end;
        return offset === null ? null : { line, offset };
    }

    private getLastEnvironmentEnds(): Map<string, number> {
        const ends = new Map<string, number>();
        this.lines.forEach((text, line) => getEnvironmentEnds(text)
            .forEach((_, name) => ends.set(name, line)));
        return ends;
    }

    private getBracketDepths(syntax: BracketSyntax): BracketDepths {
        const key = `${syntax.opening}${syntax.hasComments ? '%' : ''}`;
        let depths = this.bracketDepths.get(key);
        if (!depths) {
            depths = new BracketDepths(this.lines, syntax);
            this.bracketDepths.set(key, depths);
        }
        return depths;
    }
}

/** Nesting depths at every line, to find the line which closes a bracket on another. */
class BracketDepths {
    private static readonly GROUP_SIZE = 256;
    /** The depth before each line, relative to the first. */
    private readonly depths: number[] = [0];
    /** The lowest depth which a closing bracket on each line reaches. */
    private readonly lowest: number[] = [];
    private readonly lowestOfGroup: number[] = [];

    constructor(lines: readonly string[], syntax: BracketSyntax) {
        lines.forEach((text, line) => {
            const brackets = readBrackets(text, 0, 0, syntax, true);
            const lowest = this.depths[line] + brackets.lowest;
            const group = Math.floor(line / BracketDepths.GROUP_SIZE);
            this.depths.push(this.depths[line] + brackets.depth);
            this.lowest.push(lowest);
            this.lowestOfGroup[group] = Math.min(this.lowestOfGroup[group] ?? Infinity, lowest);
        });
    }

    getChange(from: number, to: number): number {
        return this.depths[to] - this.depths[from];
    }

    /** Find the first line at or after `from` which closes `depth` open brackets, or -1. */
    findClosingLine(from: number, depth: number): number {
        const closed = (this.depths[from] ?? 0) - depth;
        for (let line = from; line < this.lowest.length;) {
            const group = Math.floor(line / BracketDepths.GROUP_SIZE);
            if (this.lowestOfGroup[group] > closed) {
                line = (group + 1) * BracketDepths.GROUP_SIZE;
            } else if (this.lowest[line] <= closed) {
                return line;
            } else {
                line++;
            }
        }
        return -1;
    }
}

/** Follow brackets to the one which closes all, or to the end of a line. */
function readBrackets(
    content: string,
    offset: number,
    depth: number,
    { opening, closing, hasComments }: BracketSyntax,
    readsWholeLine = false
): { end: number | null; depth: number; lowest: number } {
    let lowest = Infinity;
    for (let cursor = offset; cursor < content.length; cursor++) {
        const character = content[cursor];
        if (character === '\\') {
            cursor++;
        } else if (hasComments && character === '%') {
            break;
        } else if (character === opening) {
            depth++;
        } else if (character === closing) {
            depth--;
            lowest = Math.min(lowest, depth);
            if (depth === 0 && !readsWholeLine) {
                return { end: cursor + 1, depth, lowest };
            }
        }
    }
    return { end: null, depth, lowest };
}
