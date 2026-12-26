import { normalizeRanges, parseCharacterRanges } from '../../../../src/pandoc/core/pdf/characterRanges';
import { PdfFontLibrary } from '../../../../src/pandoc/core/pdf/fontLibrary';
import type { FontFace } from '../../../../src/pandoc/core/pdf/fontFaces';
import type { PandocSystemPort } from '../../../../src/pandoc/core/ports';
import { createSystem } from '../guiFixture';

const LATIN = '20-7e a0-17f 2010-2026';
export const HAN = '3000-303f 4e00-9fff ff00-ffef';
export const CYRILLIC = '400-4ff';

/** A font with Latin letters and `characters`, in the notation of fontconfig. */
export function createFace(family: string, characters: string, isMonospaced = false): FontFace {
    return {
        family,
        readInfo: async () => ({
            characters: normalizeRanges(parseCharacterRanges(`${LATIN} ${characters}`)),
            isMonospaced
        })
    };
}

export function createLibrary(...faces: FontFace[]): PdfFontLibrary {
    return new PdfFontLibrary(
        createSystem({ platform: () => ({ os: 'mac' }) }),
        { listFonts: async () => faces }
    );
}

/** A system which only has these programs, in `/usr/bin`. */
export function createSystemWith(...programs: string[]): PandocSystemPort {
    return createSystem({
        findProgram: async name => programs.includes(name) ? `/usr/bin/${name}` : undefined
    });
}

export function codes(text: string): number[] {
    return Array.from(text, character => character.codePointAt(0)!);
}
