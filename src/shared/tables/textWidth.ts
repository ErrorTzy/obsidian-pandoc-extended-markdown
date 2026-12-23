/**
 * Display widths used by Pandoc's column-aligned table readers. East Asian wide
 * characters and emoji occupy two columns; combining and format characters none.
 */

const ZERO_WIDTH_CHARACTER = /[\p{Mn}\p{Me}\p{Cf}]/u;
const FIRST_NON_LATIN_CODE_POINT = 0x300;

/** Inclusive ranges with East_Asian_Width W or F, merged across unassigned gaps. */
const WIDE_CHARACTER_RANGES: ReadonlyArray<readonly [number, number]> = [
    [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec],
    [0x23f0, 0x23f0], [0x23f3, 0x23f3], [0x25fd, 0x25fe], [0x2614, 0x2615],
    [0x2648, 0x2653], [0x267f, 0x267f], [0x2693, 0x2693], [0x26a1, 0x26a1],
    [0x26aa, 0x26ab], [0x26bd, 0x26be], [0x26c4, 0x26c5], [0x26ce, 0x26ce],
    [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5],
    [0x26fa, 0x26fa], [0x26fd, 0x26fd], [0x2705, 0x2705], [0x270a, 0x270b],
    [0x2728, 0x2728], [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755],
    [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0], [0x27bf, 0x27bf],
    [0x2b1b, 0x2b1c], [0x2b50, 0x2b50], [0x2b55, 0x2b55], [0x2e80, 0x303e],
    [0x3041, 0x3247], [0x3250, 0x4dbf], [0x4e00, 0xa4c6], [0xa960, 0xa97c],
    [0xac00, 0xd7a3], [0xf900, 0xfad9], [0xfe10, 0xfe6b], [0xff01, 0xff60],
    [0xffe0, 0xffe6], [0x16fe0, 0x1b2fb], [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf],
    [0x1f18e, 0x1f18e], [0x1f191, 0x1f19a], [0x1f200, 0x1f320], [0x1f32d, 0x1f335],
    [0x1f337, 0x1f37c], [0x1f37e, 0x1f393], [0x1f3a0, 0x1f3ca], [0x1f3cf, 0x1f3d3],
    [0x1f3e0, 0x1f3f0], [0x1f3f4, 0x1f3f4], [0x1f3f8, 0x1f43e], [0x1f440, 0x1f440],
    [0x1f442, 0x1f4fc], [0x1f4ff, 0x1f53d], [0x1f54b, 0x1f54e], [0x1f550, 0x1f567],
    [0x1f57a, 0x1f57a], [0x1f595, 0x1f596], [0x1f5a4, 0x1f5a4], [0x1f5fb, 0x1f64f],
    [0x1f680, 0x1f6c5], [0x1f6cc, 0x1f6cc], [0x1f6d0, 0x1f6d2], [0x1f6d5, 0x1f6df],
    [0x1f6eb, 0x1f6ec], [0x1f6f4, 0x1f6fc], [0x1f7e0, 0x1f7f0], [0x1f90c, 0x1f93a],
    [0x1f93c, 0x1f945], [0x1f947, 0x1f9ff], [0x1fa70, 0x1faf8], [0x20000, 0x2fffd],
    [0x30000, 0x3fffd]
];

export function getCharacterWidth(character: string): 0 | 1 | 2 {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint < FIRST_NON_LATIN_CODE_POINT) {
        return 1;
    }
    if (ZERO_WIDTH_CHARACTER.test(character)) {
        return 0;
    }
    return isWideCodePoint(codePoint) ? 2 : 1;
}

export function getTextWidth(text: string): number {
    let width = 0;
    for (const character of text) {
        width += getCharacterWidth(character);
    }
    return width;
}

/** Return the string offset at which `text` first reaches a display width. */
export function getOffsetAtWidth(text: string, startOffset: number, width: number): number {
    let offset = startOffset;
    let consumed = 0;
    while (offset < text.length && consumed < width) {
        const character = String.fromCodePoint(text.codePointAt(offset) as number);
        consumed += getCharacterWidth(character);
        offset += character.length;
    }
    return offset;
}

function isWideCodePoint(codePoint: number): boolean {
    let low = 0;
    let high = WIDE_CHARACTER_RANGES.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        const [start, end] = WIDE_CHARACTER_RANGES[middle];
        if (codePoint < start) {
            high = middle - 1;
        } else if (codePoint > end) {
            low = middle + 1;
        } else {
            return true;
        }
    }
    return false;
}
