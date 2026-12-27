import { normalizeRanges } from './characterRanges';
import type { CharacterRanges } from './characterRanges';

/**
 * Reads a part of a font file, as only a few of its many megabytes are needed. Chromium still copies
 * the whole file before it gives a part of it, so the library reads each font only once.
 */
export type FontFileReader = (offset: number, length: number) => Promise<DataView>;

export interface FontFileInfo {
    characters: CharacterRanges;
    isMonospaced: boolean;
    /** Whether LaTeX can use it for formulas. Nothing if it is not known, as fontconfig does not say it. */
    isMath?: boolean;
}

interface TableRecord {
    offset: number;
    length: number;
}

const COLLECTION = 0x74746366;
const FONT_VERSIONS = [0x00010000, 0x4f54544f, 0x74727565];
const POSTSCRIPT_NAME = 6;

/** Finds out which characters a TrueType or OpenType font has. Returns nothing for fonts LaTeX cannot use. */
export async function readFontFile(read: FontFileReader, postscriptName: string): Promise<FontFileInfo | undefined> {
    const offsets = await readFontOffsets(read);
    const fonts = await Promise.all(offsets.map(offset => readTables(read, offset)));
    const names = fonts.length > 1 ? await Promise.all(fonts.map(tables => readPostscriptName(read, tables))) : [];
    const tables = fonts[Math.max(0, names.indexOf(postscriptName))];
    const cmap = tables?.get('cmap');
    // The PDF drivers of LaTeX cannot embed variable fonts with these outlines.
    if (!cmap || tables.has('CFF2')) return undefined;

    const post = tables.get('post');
    return {
        characters: parseCharacterMap(await read(cmap.offset, cmap.length)),
        isMonospaced: post !== undefined && (await read(post.offset, 16)).getUint32(12) !== 0,
        isMath: tables.has('MATH')
    };
}

async function readFontOffsets(read: FontFileReader): Promise<number[]> {
    const header = await read(0, 12);
    if (header.getUint32(0) !== COLLECTION) return FONT_VERSIONS.includes(header.getUint32(0)) ? [0] : [];

    const count = Math.min(header.getUint32(8), 256);
    const offsets = await read(12, count * 4);
    return Array.from({ length: count }, (_, index) => offsets.getUint32(index * 4));
}

async function readTables(read: FontFileReader, offset: number): Promise<Map<string, TableRecord>> {
    const count = (await read(offset, 12)).getUint16(4);
    const directory = await read(offset + 12, count * 16);

    return new Map(Array.from({ length: count }, (_, index) => {
        const record = index * 16;
        const tag = [0, 1, 2, 3].map(byte => String.fromCharCode(directory.getUint8(record + byte))).join('');
        return [tag, { offset: directory.getUint32(record + 8), length: directory.getUint32(record + 12) }];
    }));
}

async function readPostscriptName(
    read: FontFileReader,
    tables: Map<string, TableRecord>
): Promise<string | undefined> {
    const table = tables.get('name');
    if (!table) return undefined;
    const names = await read(table.offset, table.length);
    const storage = names.getUint16(4);

    for (let index = 0; index < names.getUint16(2); index += 1) {
        const record = 6 + index * 12;
        if (names.getUint16(record + 6) !== POSTSCRIPT_NAME) continue;
        const start = storage + names.getUint16(record + 10);
        const bytes = Array.from({ length: names.getUint16(record + 8) }, (_, byte) => names.getUint8(start + byte));
        // It only has ASCII characters, in one byte or in two.
        return String.fromCharCode(...bytes.filter(byte => byte !== 0));
    }
    return undefined;
}

/** Reads the table `cmap`. */
export function parseCharacterMap(table: DataView): CharacterRanges {
    const subtables = Array.from({ length: table.getUint16(2) }, (_, index) => {
        const record = 4 + index * 8;
        return {
            platform: table.getUint16(record),
            encoding: table.getUint16(record + 2),
            offset: table.getUint32(record + 4)
        };
    }).filter(({ platform, encoding }) => platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)));

    const ranges = subtables.flatMap(({ offset }) => {
        const format = table.getUint16(offset);
        if (format === 4) return readSegments(table, offset);
        return format === 12 ? readGroups(table, offset) : [];
    });
    return normalizeRanges(ranges);
}

/** Format 4 has the characters up to U+FFFF. */
function readSegments(table: DataView, offset: number): Array<[number, number]> {
    const doubledCount = table.getUint16(offset + 6);
    const ends = offset + 14;
    const starts = ends + doubledCount + 2;
    const deltas = starts + doubledCount;
    const glyphOffsets = deltas + doubledCount;
    const ranges: Array<[number, number]> = [];

    for (let segment = 0; segment < doubledCount; segment += 2) {
        const start = table.getUint16(starts + segment);
        const end = table.getUint16(ends + segment);
        const delta = table.getUint16(deltas + segment);
        const glyphOffset = table.getUint16(glyphOffsets + segment);
        for (let code = start; code <= end && code !== 0xffff; code += 1) {
            const address = glyphOffsets + segment + glyphOffset + (code - start) * 2;
            const glyph = glyphOffset === 0 ? (code + delta) & 0xffff :
                address + 2 <= table.byteLength ? table.getUint16(address) : 0;
            // Glyph 0 is the box which stands for a missing character.
            if (glyph === 0) continue;
            const last = ranges[ranges.length - 1];
            if (last && last[1] === code - 1) last[1] = code;
            else ranges.push([code, code]);
        }
    }
    return ranges;
}

/** Format 12 has all characters. */
function readGroups(table: DataView, offset: number): Array<[number, number]> {
    return Array.from({ length: table.getUint32(offset + 12) }, (_, index) => {
        const group = offset + 16 + index * 12;
        const start = table.getUint32(group) + (table.getUint32(group + 8) === 0 ? 1 : 0);
        return [start, table.getUint32(group + 4)] as [number, number];
    }).filter(([start, end]) => start <= end);
}
