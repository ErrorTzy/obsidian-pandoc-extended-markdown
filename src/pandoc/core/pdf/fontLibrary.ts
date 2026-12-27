import { missingCharacters } from './characterRanges';
import { isMonospacedFont, listFontFaces } from './fontFaces';
import { preferredFonts } from './knownFonts';
import type { PandocFontPort, PandocSystemPort } from '../ports';
import type { FontFace, FontFaceList } from './fontFaces';
import type { FontFileInfo } from './fontFile';
import type { FontScript } from './scripts';

/** What a font must have. */
export interface FontRequest {
    script: FontScript;
    characters: readonly number[];
    /** Fonts without all of these do not fit, as they set the whole text and not only `characters`. */
    baseCharacters?: readonly number[];
}

export interface FittingFont {
    family: string;
    /** Characters which no installed font has together with the others. */
    missing: number[];
}

/** How many fonts are read at once, so that the UI can go on meanwhile. */
const BATCH_SIZE = 8;
/** With more missing characters a text cannot be read. */
const MAX_MISSING_PART = 0.05;

/** The installed fonts and their characters, which are only read when they are asked for. */
export class PdfFontLibrary {
    private readonly system: Pick<PandocSystemPort, 'platform' | 'runProcess'>;
    private readonly port: PandocFontPort;
    private readonly infos = new Map<string, Promise<FontFileInfo | undefined>>();
    /** By the name in small letters, as the user writes it. */
    private readonly mathFonts = new Map<string, Promise<FontFileInfo | undefined>>();
    private list?: Promise<FontFaceList>;

    constructor(system: Pick<PandocSystemPort, 'platform' | 'runProcess'>, port: PandocFontPort) {
        this.system = system;
        this.port = port;
    }

    /** Makes it find fonts which were installed or replaced meanwhile. */
    refresh(): void {
        this.list = undefined;
        this.infos.clear();
        this.mathFonts.clear();
    }

    /** Whether it knows all installed fonts, and not only those of the system. */
    async isComplete(): Promise<boolean> {
        return !(await this.load()).isAssumed;
    }

    /**
     * The font which `wanted` names if it fits, else the first good one. If none has all characters, it
     * is the one with the fewest missing ones, as long as these are only a few.
     */
    async choose(request: FontRequest, wanted?: string): Promise<FittingFont | undefined> {
        const { faces } = await this.load();
        const byFamily = new Map(faces.map(face => [face.family, face]));
        const names = [...new Set([...(wanted ? [wanted] : []), ...preferredFonts(request.script)])];
        const preferred = names.flatMap(name => byFamily.get(name) ?? []);
        const others = faces.filter(face => !preferred.includes(face));
        let best: FittingFont | undefined;

        for (const candidates of [preferred, others]) {
            for (let index = 0; index < candidates.length; index += BATCH_SIZE) {
                const found = await this.check(candidates.slice(index, index + BATCH_SIZE), request);
                for (const font of found) {
                    if (!best || font.missing.length < best.missing.length) best = font;
                }
                if (best?.missing.length === 0) return best;
            }
        }
        return best && best.missing.length <= request.characters.length * MAX_MISSING_PART ? best : undefined;
    }

    /** All fonts which have the characters, the best ones first. `missing` are those which no font has to have. */
    async listFitting(
        { script, characters, baseCharacters }: FontRequest,
        missing: readonly number[] = []
    ): Promise<string[]> {
        const { faces } = await this.load();
        const required = characters.filter(character => !missing.includes(character));
        const request = { script, characters: required, baseCharacters };
        const families: string[] = [];
        for (let index = 0; index < faces.length; index += BATCH_SIZE) {
            const found = await this.check(faces.slice(index, index + BATCH_SIZE), request);
            families.push(...found.filter(font => font.missing.length === 0).map(({ family }) => family));
        }
        const preferred = preferredFonts(script);
        const rank = (family: string) => preferred.indexOf(family) < 0 ? preferred.length : preferred.indexOf(family);
        return families.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    }

    /**
     * The characters which a font does not have, or nothing if the font is not known. LaTeX does not
     * care about the case of names.
     */
    async findMissing(family: string, characters: readonly number[]): Promise<number[] | undefined> {
        const { faces } = await this.load();
        const face = faces.find(candidate => candidate.family.toLowerCase() === family.trim().toLowerCase());
        const info = face && await this.readInfo(face);
        return info && missingCharacters(info.characters, characters);
    }

    /** What is known about a font for formulas, or nothing if the font is not known. Each plan asks for it. */
    readMathFont(family: string): Promise<FontFileInfo | undefined> {
        const name = family.trim().toLowerCase();
        const known = this.mathFonts.get(name) ?? this.findMathFont(family);
        this.mathFonts.set(name, known);
        return known;
    }

    private async findMathFont(family: string): Promise<FontFileInfo | undefined> {
        const { faces, isAssumed } = await this.load();
        if (isAssumed) return undefined;
        const info = await this.readNamed(faces, family);
        if (!info || info.isMath !== undefined) return info;
        // Fontconfig does not know it, but the file does.
        const file = await this.readNamed(await this.port.listFonts(), family);
        return { ...info, isMath: file?.isMath };
    }

    private async readNamed(faces: FontFace[], family: string): Promise<FontFileInfo | undefined> {
        const name = family.trim().toLowerCase();
        return faces.find(face => face.family.toLowerCase() === name)?.readInfo().catch(() => undefined);
    }

    private load(): Promise<FontFaceList> {
        return this.list ??= listFontFaces(this.system, this.port);
    }

    private async check(
        faces: FontFace[],
        { script, characters, baseCharacters = [] }: FontRequest
    ): Promise<FittingFont[]> {
        const fonts = await Promise.all(faces.map(async face => {
            const info = await this.readInfo(face);
            if (!info || (script === 'code' && !isMonospacedFont(face.family, info))) return [];
            if (missingCharacters(info.characters, baseCharacters).length > 0) return [];
            return [{ family: face.family, missing: missingCharacters(info.characters, characters) }];
        }));
        return fonts.flat();
    }

    private readInfo(face: FontFace): Promise<FontFileInfo | undefined> {
        const known = this.infos.get(face.family);
        if (known) return known;
        // A font which cannot be read is as good as none.
        const info = face.readInfo().catch(() => undefined);
        this.infos.set(face.family, info);
        return info;
    }
}
