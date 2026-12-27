import { QUERY_TIMEOUT_MS } from '../pandocCall';
import { parseCharacterRanges } from './characterRanges';
import { isUsableFontName } from './fontNames';
import { assumedSystemFonts } from './knownFonts';
import type { FontFileInfo } from './fontFile';
import type { PandocFontPort, PandocSystemPort } from '../ports';

/** The upright and normal style of an installed font. */
export interface FontFace {
    /** The name under which LaTeX and CSS find the font. */
    family: string;
    /** Nothing for fonts which LaTeX cannot use. */
    readInfo(): Promise<FontFileInfo | undefined>;
}

export interface FontFaceList {
    faces: FontFace[];
    /** Whether these are only the fonts which each computer with this system has. */
    isAssumed: boolean;
}

const FC_LIST_FORMAT =
    '%{family[0]}\t%{weight}\t%{slant}\t%{width}\t%{variable}\t%{spacing}\t%{fontformat}\t%{file}\t%{charset}\n';
const VARIABLE = 'True';
const MONOSPACED_SPACING = 90;
const MONOSPACED_NAME = /\b(?:mono|code|console|consolas|courier|menlo|monaco|typewriter|fixed)\b/i;

/**
 * Lists the installed fonts. On Linux, fontconfig knows their characters. Elsewhere Obsidian can read
 * the files of the fonts, unless its installer is from before Chromium 103.
 */
export async function listFontFaces(
    system: Pick<PandocSystemPort, 'platform' | 'runProcess'>,
    fonts: PandocFontPort
): Promise<FontFaceList> {
    const { os } = system.platform();
    if (os === 'linux') {
        const { ok, stdout } = await system.runProcess({
            executable: 'fc-list',
            args: ['-f', FC_LIST_FORMAT],
            timeoutMs: QUERY_TIMEOUT_MS
        });
        const faces = ok ? parseFontList(stdout) : [];
        if (faces.length > 0) return { faces, isAssumed: false };
    }

    const installed = (await fonts.listFonts()).filter(({ family }) => isUsableFontName(family));
    return installed.length > 0 ?
        { faces: installed, isAssumed: false } :
        { faces: assumedSystemFonts(os), isAssumed: true };
}

/** Reads the output of `fc-list` with `FC_LIST_FORMAT`. */
export function parseFontList(output: string): FontFace[] {
    const faces = new Map<string, FontFace>();
    const rows = output.split('\n').map(line => line.split('\t'));
    // Fontconfig lists a variable font once as such, and once for each of its styles as if they were not.
    const variableFiles = new Set(rows.filter(row => row[4] === VARIABLE).map(row => row[7]));
    for (const [family, weight, slant, width, , spacing, format, file, characters] of rows) {
        const isRegular = Number(weight) >= 75 && Number(weight) <= 100 && slant === '0' && width === '100';
        // XeLaTeX cannot embed variable fonts with CFF outlines.
        const isUsable = format === 'TrueType' || (format === 'CFF' && !variableFiles.has(file));
        if (!characters || !isRegular || !isUsable || !isUsableFontName(family)) continue;
        // The normal weight, 80, wins over others like Medium.
        if (faces.has(family) && weight !== '80') continue;
        const isMonospaced = Number(spacing) >= MONOSPACED_SPACING;
        faces.set(family, {
            family,
            readInfo: async () => ({ characters: parseCharacterRanges(characters), isMonospaced })
        });
    }
    return [...faces.values()];
}

/** Also true for fonts which do not say so themselves. */
export function isMonospacedFont(family: string, info: FontFileInfo): boolean {
    return info.isMonospaced || MONOSPACED_NAME.test(family);
}
