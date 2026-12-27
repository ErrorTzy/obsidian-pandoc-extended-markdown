import { freeFonts } from '../pdf/knownFonts';
import { isWordInMath } from '../pdf/mathCharacters';
import { needsLualatex } from '../pdf/scripts';
import type { PdfFontChoice } from '../pdf/pdfFonts';
import type { LatexEngine, PdfOptionSource } from '../pdf/pdfOptions';
import type { PdfPlan } from '../pdf/pdfPlan';
import type { PandocProblem } from './types';

export interface MissingCharactersContext {
    engine: LatexEngine;
    hasLualatex: boolean;
    /** The missing characters which LuaLaTeX could show. */
    shownByLualatex: number[];
}

/** Where the user has set something, in words. */
export const PDF_OPTION_PLACES: Record<PdfOptionSource, string> = {
    note: 'in the properties of this note',
    preset: 'in this preset'
};

/** What LaTeX has left out of a PDF. */
export interface LostCharacters {
    characters: string[];
    /** Whether it has left out others, which it does not name. */
    hasUnnamed: boolean;
}

/** What LaTeX writes in its log for each character which it leaves out. */
const MISSING_CHARACTER = /Missing character: There is no (\S+)(?:[^\n]*? in font ([^\n]*))?/g;
/**
 * The old fonts of TeX, which pdfLaTeX uses, are named without options. For them, LaTeX names a
 * place in the font instead of the character of the note.
 */
const OLD_FONT = /^[\w.+-]+!$/;
const MAX_LISTED = 8;
const GROUPS: Array<[RegExp, string]> = [[/^[a-z]$/i, 'Latin letters'], [/^[0-9]$/, 'digits']];

/** Says before an export which characters the PDF will lack, and why. The PDF can still be made. */
export function describeMissingCharacters(
    fonts: PdfFontChoice[],
    context: MissingCharactersContext
): PandocProblem | undefined {
    const lacking = fonts.filter(({ isIgnored, missing }) => isIgnored || missing.length > 0);
    if (lacking.length === 0) return undefined;

    const isLimit = ({ script }: PdfFontChoice) => context.engine === 'xelatex' && needsLualatex(script);
    const links = lacking
        .filter(font => !font.setBy && font.script !== 'math' && !isLimit(font))
        .flatMap(({ script }) => freeFonts(script))
        .filter((font, index, all) => all.findIndex(({ url }) => url === font.url) === index)
        .map(({ name, url }) => ({ text: name, url }));
    const alternative = context.shownByLualatex.length > 0 &&
        `LuaLaTeX can show ${listCharacters(context.shownByLualatex)}.`;

    return {
        id: 'characters-missing',
        title: lacking.some(({ missing }) => missing.length > 0) ?
            'Some characters will be missing in the PDF.' :
            'LaTeX cannot use your font for formulas.',
        explanation: [
            ...lacking.map(font => isLimit(font) ? explainLimit(font, context) :
                font.script === 'math' ? explainMath(font) : explainFont(font)),
            alternative
        ].filter(Boolean).join(' '),
        actions: [
            ...(alternative ? ['use-lualatex' as const] : []),
            'check-again'
        ],
        links: links.length > 0 ? links : undefined
    };
}

/** Says that the plugin has taken LuaLaTeX, as XeLaTeX would lose these characters. */
export function describeChosenEngine(lost: number[]): PandocProblem | undefined {
    return lost.length > 0 ? {
        id: 'engine-chosen',
        title: 'This PDF is made with LuaLaTeX.',
        explanation: `XeLaTeX would lose ${listCharacters(lost)}.`,
        actions: ['use-xelatex']
    } : undefined;
}

/** Reads the characters which are missing from what Pandoc writes of the log of LaTeX. */
export function readLostCharacters(log: string): LostCharacters {
    const lines = Array.from(log.matchAll(MISSING_CHARACTER), ([, character, font = '']) => ({
        character,
        isPlace: OLD_FONT.test(font.trim())
    }));
    return {
        characters: [...new Set(lines.filter(({ isPlace }) => !isPlace).map(({ character }) => character))],
        hasUnnamed: lines.some(({ isPlace }) => isPlace)
    };
}

/** Whether the plan has already warned of all characters which LaTeX reports in `problem`. */
export function isForeseen(problem: PandocProblem | undefined, plan: PdfPlan | undefined): boolean {
    if (problem?.id !== 'characters-missing' || !plan?.warning) return false;
    const foreseen = new Set(plan.fonts.flatMap(({ missing }) => missing));
    const { characters, hasUnnamed } = readLostCharacters(problem.details ?? '');
    return !hasUnnamed && characters.every(character => foreseen.has(character.codePointAt(0)!));
}

function explainFont({ family, missing, setBy }: PdfFontChoice): string {
    const characters = listCharacters(missing);
    if (setBy) return `“${setBy.value}”, which is set ${PDF_OPTION_PLACES[setBy.source]}, does not have ${characters}.`;
    return family === undefined ?
        `The plugin found no font with ${characters}.` :
        `“${family}” does not have ${characters}, and no other font fits better.`;
}

function explainMath({ isIgnored, missing, setBy }: PdfFontChoice): string {
    const words = missing.filter(isWordInMath);
    const symbols = missing.filter(code => !isWordInMath(code));
    const font = setBy && `“${setBy.value}”, which is set ${PDF_OPTION_PLACES[setBy.source]},`;

    return [
        isIgnored && `${font} is not made for formulas, so LaTeX uses its own font for them.`,
        symbols.length > 0 && (font && !isIgnored ?
            `${font} does not have ${listCharacters(symbols)}.` :
            `The font for formulas does not have ${listCharacters(symbols)}.`),
        words.length > 0 && `Formulas cannot show ${listCharacters(words)}. Write words in them as \\text{…}.`
    ].filter(Boolean).join(' ');
}

function explainLimit({ missing }: PdfFontChoice, { hasLualatex }: MissingCharactersContext): string {
    const reason = hasLualatex ? '' : ' LuaLaTeX can, but it is not installed.';
    return `XeLaTeX cannot show ${listCharacters(missing)}.${reason}`;
}

function listCharacters(codes: readonly number[]): string {
    const characters = codes.map(code => String.fromCodePoint(code));
    const all = [...new Set(characters.map(character =>
        GROUPS.find(([pattern]) => pattern.test(character))?.[1] ?? character))];
    const listed = all.slice(0, MAX_LISTED).join(', ');
    return all.length > MAX_LISTED ? `${listed}, and ${all.length - MAX_LISTED} more` : listed;
}
