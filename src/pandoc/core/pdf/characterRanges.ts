/** Characters as sorted ranges of code points, with both ends included. */
export type CharacterRanges = ReadonlyArray<readonly [number, number]>;

/** Reads the notation of fontconfig, such as `20-7e a0 4e00-9fff`. */
export function parseCharacterRanges(text: string): CharacterRanges {
    return text.split(/\s+/).flatMap(part => {
        const match = /^([0-9a-f]+)(?:-([0-9a-f]+))?$/i.exec(part);
        if (!match) return [];
        const start = parseInt(match[1], 16);
        return [[start, match[2] ? parseInt(match[2], 16) : start] as const];
    });
}

export function hasCharacter(ranges: CharacterRanges, code: number): boolean {
    let low = 0;
    let high = ranges.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        const [start, end] = ranges[middle];
        if (code < start) high = middle - 1;
        else if (code > end) low = middle + 1;
        else return true;
    }
    return false;
}

export function missingCharacters(ranges: CharacterRanges, codes: readonly number[]): number[] {
    return codes.filter(code => !hasCharacter(ranges, code));
}

/** Sorts ranges and joins those which touch, as a search needs them. */
export function normalizeRanges(ranges: ReadonlyArray<readonly [number, number]>): CharacterRanges {
    const result: Array<[number, number]> = [];
    for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
        const last = result[result.length - 1];
        if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
        else result.push([start, end]);
    }
    return result;
}
