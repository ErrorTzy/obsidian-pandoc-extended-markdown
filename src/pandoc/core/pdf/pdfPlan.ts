import { describeMissingFont, describeMissingLatex } from '../problems/installGuides';
import { describeChosenEngine, describeMissingCharacters } from '../problems/missingCharacters';
import { findLatexEngines, isInPath } from './latexEngines';
import { readNoteCharacters } from './noteCharacters';
import { chooseLualatexFonts, chooseXelatexFonts, isComplete } from './pdfFonts';
import { readPdfOptions, toLatexEngine } from './pdfOptions';
import { hasWords, needsLualatex, scriptInfo } from './scripts';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';
import type { PandocSystemPort } from '../ports';
import type { MissingCharactersContext } from '../problems/missingCharacters';
import type { PandocProblem } from '../problems/types';
import type { PdfFontLibrary } from './fontLibrary';
import type { InstalledEngines } from './latexEngines';
import type { NoteCharacters } from './noteCharacters';
import type { PdfFontChoice, PdfFontPlan, PdfFontRequest, RememberedFonts } from './pdfFonts';
import type { LatexEngine, PdfOption, PdfOptions } from './pdfOptions';

export interface PdfPlanRequest {
    profile: ExportProfile;
    variables: ExportVariables;
    /** The text of the note, if it is known. */
    source?: string;
    env: Record<string, string>;
    remembered: RememberedFonts;
}

export interface PdfPlanPorts {
    system: Pick<PandocSystemPort, 'findProgram' | 'pathDelimiter' | 'platform' | 'readText'>;
    library: PdfFontLibrary;
}

/** How a note becomes a PDF. */
export interface PdfPlan {
    /** What has to be added to the arguments of the profile. */
    args: string[];
    fonts: PdfFontChoice[];
    /** The program which makes the PDF, if it was found. */
    engineFile?: string;
    /** Is set if the user has decided about the engine. */
    engineSetBy?: PdfOption['source'];
    /** Why there cannot be a PDF yet. */
    problem?: PandocProblem;
    /** Which characters the PDF will lack. */
    warning?: PandocProblem;
    /** Why the plugin has taken LuaLaTeX, so that the user can decide otherwise. */
    notice?: PandocProblem;
}

type UnicodeEngine = Exclude<LatexEngine, 'pdflatex'>;

const FONT_VARIABLES = ['mainfont', 'sansfont', 'monofont', 'mathfont', 'CJKmainfont'];
/** Packages which set fonts, and their commands. `\setmainlanguage` of polyglossia is none of them. */
const FONT_PACKAGES = /fontspec|xecjk|ctex|luatexja|\\set(?:main|sans|mono|cjk\w*)font/i;
const FONT_CHOOSERS = { xelatex: chooseXelatexFonts, lualatex: chooseLualatexFonts };
/** What the choosers have answered to the request of a plan. */
const CHOSEN_FONTS = new WeakMap<PdfFontRequest, Partial<Record<UnicodeEngine, Promise<PdfFontPlan>>>>();

/** Chooses the engine and the fonts for a PDF, or nothing for other files. The user’s own choice always wins. */
export async function planPdf(request: PdfPlanRequest, ports: PdfPlanPorts): Promise<PdfPlan | undefined> {
    const options = readPdfOptions(request.profile, request.variables);
    if (!options) return undefined;

    const language = options.variables.get('lang')?.value;
    const characters = readNoteCharacters([request.source ?? '', ...options.texts].join('\n'), language);
    const fonts: PdfFontRequest = { characters, options, remembered: request.remembered, library: ports.library };
    return options.engine ?
        planOwnEngine(options.engine, fonts, request, ports) :
        planAutomatic(fonts, request, ports);
}

async function planOwnEngine(
    { value, source }: PdfOption,
    fonts: PdfFontRequest,
    { env }: PdfPlanRequest,
    { system }: PdfPlanPorts
): Promise<PdfPlan> {
    const engine = toLatexEngine(value);
    const engineFile = await system.findProgram(value, env.PATH);
    const { args, fonts: choices } = engine === undefined || engine === 'pdflatex' ?
        { args: [], fonts: [] } :
        await chooseFonts(engine, fonts);

    return {
        // Pandoc does not read the engine from the properties.
        args: [...(source === 'note' ? [`--pdf-engine=${value}`] : []), ...args],
        fonts: choices,
        engineFile,
        engineSetBy: source,
        warning: engine && await describeMissing(engine, choices, fonts, {
            hasLualatex: await system.findProgram('lualatex', env.PATH) !== undefined
        })
    };
}

async function planAutomatic(
    fonts: PdfFontRequest,
    { env }: PdfPlanRequest,
    { system }: PdfPlanPorts
): Promise<PdfPlan> {
    const installed = await findLatexEngines(system, env);
    const needsUnicode = !fonts.characters.isBasic || hasOwnFonts(fonts.options);
    const engine = chooseUnicodeEngine(installed, fonts.characters);
    // A file with properties may name fonts, which pdfLaTeX does not use. It is not a reason to stop.
    const prefersUnicode = needsUnicode || (fonts.options.hasMetadataFile && engine !== undefined);
    if (!prefersUnicode && installed.pdflatex) return createPlan('pdflatex', { args: [], fonts: [] });

    if (!engine) {
        const reason = installed.pdflatex && 'Your LaTeX lacks XeLaTeX, which the characters or fonts of this note need.';
        return { args: [], fonts: [], problem: await describeMissingLatex(system, env, reason) };
    }

    let plan = createPlan(engine, await chooseFonts(engine, fonts));
    const hasLualatex = installed.lualatex !== undefined;
    if (engine === 'xelatex' && hasLualatex && !plan.fonts.every(isComplete)) {
        const alternative = createPlan('lualatex', await chooseFonts('lualatex', fonts));
        if (countMissing(alternative) < countMissing(plan)) plan = alternative;
    }
    const lacking = plan.fonts.find(({ script, family }) => hasWords(script) && family === undefined);
    if (!lacking) {
        return {
            ...plan,
            warning: await describeMissing(plan.engine, plan.fonts, fonts, { hasLualatex }),
            notice: plan.engine === 'lualatex' && installed.xelatex ?
                describeChosenEngine(lostWithoutLualatex(plan.fonts, (await chooseFonts('xelatex', fonts)).fonts)) :
                undefined
        };
    }

    const { name, tag } = scriptInfo(lacking.script);
    const problem = tag && !installed.lualatex ?
        await describeMissingLatex(system, env, `Your LaTeX lacks LuaLaTeX, which ${name} text needs.`) :
        describeMissingFont(lacking, system.platform());
    return { ...plan, problem };

    function createPlan(name: LatexEngine, { args, fonts: choices }: PdfFontPlan): PdfPlan & { engine: LatexEngine } {
        const engineFile = installed[name]!;
        const program = isInPath(env, engineFile, system.pathDelimiter()) ? name : engineFile;
        return { args: [`--pdf-engine=${program}`, ...args], fonts: choices, engineFile, engine: name };
    }
}

function chooseUnicodeEngine(installed: InstalledEngines, { needs }: NoteCharacters): UnicodeEngine | undefined {
    const needsFallbackFonts = needs.some(({ script }) => needsLualatex(script));
    // XeLaTeX is faster, but only sets the text in one font.
    const order: UnicodeEngine[] = needsFallbackFonts ? ['lualatex', 'xelatex'] : ['xelatex', 'lualatex'];
    return order.find(engine => installed[engine]);
}

/** Warns of missing characters, and says whether LuaLaTeX could show them. */
async function describeMissing(
    engine: LatexEngine,
    choices: PdfFontChoice[],
    request: PdfFontRequest,
    context: Pick<MissingCharactersContext, 'hasLualatex'>
): Promise<PandocProblem | undefined> {
    const canCompare = engine === 'xelatex' && context.hasLualatex && countMissing({ fonts: choices }) > 0;
    const shownByLualatex = canCompare ?
        lostWithoutLualatex((await chooseFonts('lualatex', request)).fonts, choices) :
        [];
    return describeMissingCharacters(choices, { ...context, engine, shownByLualatex });
}

/** The characters which XeLaTeX lacks and LuaLaTeX does not. */
function lostWithoutLualatex(lualatex: PdfFontChoice[], xelatex: PdfFontChoice[]): number[] {
    const lacking = new Set(lualatex.flatMap(({ missing }) => missing));
    return [...new Set(xelatex.flatMap(({ missing }) => missing))].filter(code => !lacking.has(code));
}

/**
 * A note which loads its own font packages does not need ours. With a file of properties, ours would
 * replace the fonts which it names. A plan asks several times for the same engine.
 */
function chooseFonts(engine: UnicodeEngine, request: PdfFontRequest): Promise<PdfFontPlan> {
    const { options } = request;
    if (loadsFontPackages(options) || options.hasMetadataFile) return Promise.resolve({ args: [], fonts: [] });
    const chosen = CHOSEN_FONTS.get(request) ?? {};
    CHOSEN_FONTS.set(request, chosen);
    return chosen[engine] ??= FONT_CHOOSERS[engine](request);
}

function hasOwnFonts(options: PdfOptions): boolean {
    return FONT_VARIABLES.some(name => options.variables.has(name)) || loadsFontPackages(options);
}

function loadsFontPackages({ variables }: PdfOptions): boolean {
    return ['header-includes', 'documentclass'].some(name => FONT_PACKAGES.test(variables.get(name)?.value ?? ''));
}

function countMissing({ fonts }: Pick<PdfPlan, 'fonts'>): number {
    return fonts.reduce((sum, { missing }) => sum + missing.length, 0);
}

/** Adds what the plan has decided. Stored profiles do not change. */
export function applyPdfPlan(profile: PandocExportProfile, plan: PdfPlan | undefined): PandocExportProfile {
    return plan && plan.args.length > 0 ?
        { ...profile, extraArgs: [...(profile.extraArgs ?? []), ...plan.args] } :
        profile;
}
