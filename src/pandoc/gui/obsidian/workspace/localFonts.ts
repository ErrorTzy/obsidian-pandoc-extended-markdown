import { readFontFile } from '../../../core';
import type { FontFace, PandocFontPort } from '../../../core';

/** `FontData` of the Local Font Access API, which TypeScript does not know. */
interface LocalFont {
    family: string;
    fullName: string;
    postscriptName: string;
    style: string;
    blob(): Promise<Blob>;
}

/** The names of the normal style, the usual one first. */
const REGULAR_STYLES = ['regular', 'normal', 'book', 'roman', 'medium', 'w3', 'w4'];

/** The fonts which Chromium finds. Before version 103, it does not list them. */
export const localFonts: PandocFontPort = {
    listFonts: async () => {
        const host = window as Window & { queryLocalFonts?: () => Promise<LocalFont[]> };
        if (!host.queryLocalFonts) return [];
        try {
            return chooseRegularFonts(await host.queryLocalFonts()).map(createFace);
        } catch (error) {
            console.warn('Failed to list the installed fonts.', error);
            return [];
        }
    }
};

function chooseRegularFonts(fonts: LocalFont[]): LocalFont[] {
    const byFamily = new Map<string, LocalFont>();
    for (const font of fonts) {
        const known = byFamily.get(font.family);
        if (styleRank(font) < REGULAR_STYLES.length && (!known || styleRank(font) < styleRank(known))) {
            byFamily.set(font.family, font);
        }
    }
    return [...byFamily.values()];
}

function styleRank({ style }: LocalFont): number {
    const rank = REGULAR_STYLES.indexOf(style.toLowerCase());
    return rank < 0 ? REGULAR_STYLES.length : rank;
}

function createFace(font: LocalFont): FontFace {
    return {
        family: font.family,
        readInfo: async () => {
            // Chromium copies the whole file into memory for this.
            const file = await font.blob();
            const read = async (offset: number, length: number) =>
                new DataView(await file.slice(offset, offset + length).arrayBuffer());
            return readFontFile(read, font.postscriptName);
        }
    };
}
