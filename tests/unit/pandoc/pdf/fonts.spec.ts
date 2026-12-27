import { describe, expect, it, jest } from '@jest/globals';

import { listFontFaces, parseFontList } from '../../../../src/pandoc/core/pdf/fontFaces';
import { readFontFile } from '../../../../src/pandoc/core/pdf/fontFile';
import { PdfFontLibrary } from '../../../../src/pandoc/core/pdf/fontLibrary';
import { isUsableFontName } from '../../../../src/pandoc/core/pdf/fontNames';
import { createRunResult, createSystem } from '../guiFixture';
import { codes, createFace, createLibrary, CYRILLIC, HAN } from './pdfFixture';

describe('installed fonts', () => {
    it('come from fontconfig with their characters', async () => {
        const faces = parseFontList([
            fontLine('Noto Serif', { weight: '180' }),
            fontLine('Noto Serif', { characters: '20-7e' }),
            fontLine('Slanted', { slant: '100' }),
            fontLine('Variable', { variable: 'True', format: 'CFF' }),
            fontLine('Bitmap', { format: 'PCF' }),
            fontLine('Bad\\name'),
            fontLine('Fixed', { spacing: '100' })
        ].join('\n'));

        expect(faces.map(({ family }) => family)).toEqual(['Noto Serif', 'Fixed']);
        await expect(faces[0].readInfo()).resolves.toEqual({ characters: [[0x20, 0x7e]], isMonospaced: false });
        await expect(faces[1].readInfo()).resolves.toMatchObject({ isMonospaced: true });
    });

    it('leave out the styles of a variable font which LaTeX cannot embed', () => {
        // Fontconfig lists such a font once as variable, and once for each of its styles.
        const cantarell = { format: 'CFF', file: '/usr/share/fonts/opentype/cantarell/Cantarell-VF.otf' };
        const faces = parseFontList([
            fontLine('Cantarell', { ...cantarell, weight: '80' }),
            fontLine('Cantarell', { ...cantarell, weight: '[0 205]', variable: 'True' }),
            fontLine('Static', { format: 'CFF', file: '/fonts/Static.otf' }),
            fontLine('Inter', { file: '/fonts/Inter-VF.ttf' }),
            fontLine('Inter', { file: '/fonts/Inter-VF.ttf', weight: '[100 900]', variable: 'True' })
        ].join('\n'));

        expect(faces.map(({ family }) => family)).toEqual(['Static', 'Inter']);
    });

    it('come from Obsidian where fontconfig is missing', async () => {
        const face = createFace('Songti SC', HAN);
        const fonts = { listFonts: async () => [face] };
        const linux = createSystem({ runProcess: async () => createRunResult({ ok: false }) });
        const mac = createSystem({ platform: () => ({ os: 'mac' }) });

        await expect(listFontFaces(linux, fonts)).resolves.toEqual({ faces: [face], isAssumed: false });
        await expect(listFontFaces(mac, fonts)).resolves.toEqual({ faces: [face], isAssumed: false });
    });

    it('are those of the system if Obsidian cannot list them', async () => {
        const windows = createSystem({ platform: () => ({ os: 'windows' }) });
        const { faces, isAssumed } = await listFontFaces(windows, { listFonts: async () => [] });

        expect(isAssumed).toBe(true);
        expect(faces.map(({ family }) => family)).toContain('Microsoft YaHei');
    });

    it('have names which LaTeX and CSS can use', () => {
        expect(['Noto Serif CJK SC', '方正楷体', "O'Font (2)"].map(isUsableFontName)).toEqual([true, true, true]);
        expect(['a"b', 'a}b', '\\input', '.Hidden', 'a,b', ''].map(isUsableFontName)).not.toContain(true);
    });
});

describe('font library', () => {
    const sans = createFace('Any Sans', HAN);
    const serif = createFace('Noto Serif CJK SC', HAN);
    const latin = createFace('Latin', '');
    const request = { script: 'zh-Hans' as const, characters: codes('中文') };

    it('chooses the font of the user, else a preferred one', async () => {
        const library = createLibrary(latin, sans, serif);

        await expect(library.choose(request)).resolves.toEqual({ family: 'Noto Serif CJK SC', missing: [] });
        await expect(library.choose(request, 'Any Sans')).resolves.toMatchObject({ family: 'Any Sans' });
        await expect(library.choose(request, 'Latin')).resolves.toMatchObject({ family: 'Noto Serif CJK SC' });
        await expect(library.choose(request, 'Removed')).resolves.toMatchObject({ family: 'Noto Serif CJK SC' });
        await expect(createLibrary(latin).choose(request)).resolves.toBeUndefined();
    });

    it('prefers the Noto font of a script, which has the name of the script and not of its language', async () => {
        const burmese = '1000-109f';
        const library = createLibrary(createFace('Any Font', burmese), createFace('Noto Sans Myanmar', burmese));

        await expect(library.choose({ script: 'myanmar', characters: codes('မြန်မာ') }))
            .resolves.toMatchObject({ family: 'Noto Sans Myanmar' });
    });

    it('takes a font which lacks a few characters if there is no better one', async () => {
        const characters = [...codes('中文').flatMap(code => Array.from({ length: 20 }, (_, index) => code + index)), 0x20000];

        await expect(createLibrary(latin, sans).choose({ ...request, characters }))
            .resolves.toEqual({ family: 'Any Sans', missing: [0x20000] });
    });

    it('lists only fonts which fit, the preferred ones first', async () => {
        const library = createLibrary(sans, latin, createFace('A Serif', HAN), serif);

        await expect(library.listFitting(request)).resolves.toEqual(['Noto Serif CJK SC', 'A Serif', 'Any Sans']);
        await expect(library.listFitting({ ...request, characters: [0x20000, ...request.characters] }, [0x20000]))
            .resolves.toHaveLength(3);
        await expect(library.listFitting({ ...request, baseCharacters: codes('Ж') })).resolves.toEqual([]);
    });

    it('only takes monospaced fonts for code', async () => {
        const library = createLibrary(createFace('Text', CYRILLIC), createFace('Fixed Width', CYRILLIC, true));

        await expect(library.listFitting({ script: 'code', characters: codes('код') })).resolves.toEqual(['Fixed Width']);
    });

    it('reads each font once, and finds new ones after a refresh', async () => {
        const library = createLibrary(latin);
        const read = jest.spyOn(latin, 'readInfo');
        await library.choose(request);
        await library.choose(request);
        expect(read).toHaveBeenCalledTimes(1);

        const faces = [latin];
        const mac = createSystem({ platform: () => ({ os: 'mac' }) });
        const growing = new PdfFontLibrary(mac, { listFonts: async () => [...faces] });
        await expect(growing.choose(request)).resolves.toBeUndefined();
        faces.push(serif);
        await expect(growing.choose(request)).resolves.toBeUndefined();
        growing.refresh();
        await expect(growing.choose(request)).resolves.toMatchObject({ family: 'Noto Serif CJK SC' });
    });

    it('reads a font again after a refresh, as its file can be another one', async () => {
        const faces = [createFace('Any Serif', '')];
        const mac = createSystem({ platform: () => ({ os: 'mac' }) });
        const library = new PdfFontLibrary(mac, { listFonts: async () => [...faces] });
        await expect(library.findMissing('Any Serif', codes('中'))).resolves.toEqual(codes('中'));

        faces[0] = createFace('Any Serif', HAN);
        library.refresh();
        await expect(library.findMissing('Any Serif', codes('中'))).resolves.toEqual([]);
    });

    it('only says what a font lacks if it knows the font', async () => {
        const library = createLibrary(latin, serif);

        await expect(library.findMissing('latin', codes('a中'))).resolves.toEqual(codes('中'));
        await expect(library.findMissing('Unknown', codes('中'))).resolves.toBeUndefined();
    });

    it('leaves out fonts whose files cannot be read', async () => {
        const broken = { family: 'Broken', readInfo: () => Promise.reject(new Error('EACCES')) };

        await expect(createLibrary(broken, sans).listFitting(request)).resolves.toEqual(['Any Sans']);
    });
});

describe('font files', () => {
    it('tell their characters', async () => {
        const file = createFontFile([['cmap', cmapWithSegment(0x41, 0x43)], ['post', postTable(true)]]);

        await expect(readFontFile(readerOf(file), 'Any'))
            .resolves.toEqual({ characters: [[0x41, 0x43]], isMonospaced: true, isMath: false });

        const math = createFontFile([['MATH', [0]], ['cmap', cmapWithSegment(0x41, 0x43)]]);
        await expect(readFontFile(readerOf(math), 'Any')).resolves.toMatchObject({ isMath: true });
    });

    it('are left out if LaTeX cannot use them', async () => {
        const cmap = cmapWithSegment(0x41, 0x43);

        await expect(readFontFile(readerOf(createFontFile([['cmap', cmap], ['CFF2', [0]]])), 'Any')).resolves.toBeUndefined();
        await expect(readFontFile(readerOf(new Array(20).fill(0)), 'Any')).resolves.toBeUndefined();
    });
});

function fontLine(family: string, overrides: Partial<Record<string, string>> = {}): string {
    const { weight, slant, variable, spacing, format, file, characters } = {
        weight: '80', slant: '0', variable: 'False', spacing: '', format: 'TrueType', file: `/fonts/${family}.ttf`,
        characters: '20-7e', ...overrides
    };
    return [family, weight, slant, '100', variable, spacing, format, file, characters].join('\t');
}

function readerOf(bytes: number[]) {
    return async (offset: number, length: number) =>
        new DataView(new Uint8Array(bytes.slice(offset, offset + length)).buffer);
}

function createFontFile(tables: Array<[string, number[]]>): number[] {
    const start = 12 + tables.length * 16;
    const offsets = tables.map((_, index) =>
        tables.slice(0, index).reduce((sum, [, data]) => sum + data.length, start));
    return [
        ...long(0x00010000), ...short(tables.length), ...short(0), ...short(0), ...short(0),
        ...tables.flatMap(([tag, data], index) =>
            [...codes(tag), ...long(0), ...long(offsets[index]), ...long(data.length)]),
        ...tables.flatMap(([, data]) => data)
    ];
}

/** One subtable of format 4, with a segment and the end mark. */
function cmapWithSegment(start: number, end: number): number[] {
    return [
        ...short(0), ...short(1), ...short(3), ...short(1), ...long(12),
        ...[4, 32, 0, 4, 0, 0, 0, end, 0xffff, 0, start, 0xffff, 1, 1, 0, 0].flatMap(short)
    ];
}

function postTable(isMonospaced: boolean): number[] {
    return [...long(0x00030000), ...long(0), ...long(0), ...long(isMonospaced ? 1 : 0)];
}

function short(value: number): number[] {
    return [value >> 8 & 255, value & 255];
}

function long(value: number): number[] {
    return [...short(value >>> 16), ...short(value & 0xffff)];
}
