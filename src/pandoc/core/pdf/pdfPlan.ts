import { describeMissingFont, describeMissingLatex } from '../problems/installGuides';
import { findLatexEngines, isInPath } from './latexEngines';
import { readNoteCharacters } from './noteCharacters';
import { chooseLualatexFonts, chooseXelatexFonts, isComplete } from './pdfFonts';
import { readPdfOptions, toLatexEngine } from './pdfOptions';
import { hasWords, scriptInfo } from './scripts';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';
import type { PandocSystemPort } from '../ports';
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
    system: Pick<PandocSystemPort, 'findProgram' | 'pathDelimiter' | 'platform'>;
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
}

type UnicodeEngine = Exclude<LatexEngine, 'pdflatex'>;

const FONT_VARIABLES = ['mainfont', 'sansfont', 'monofont', 'mathfont', 'CJKmainfont'];
const FONT_PACKAGES = /fontspec|xecjk|ctex|luatexja|\\set(?:main|cjk)/i;
const FONT_CHOOSERS = { xelatex: chooseXelatexFonts, lualatex: chooseLualatexFonts };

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
        engineSetBy: source
    };
}

async function planAutomatic(
    fonts: PdfFontRequest,
    { env }: PdfPlanRequest,
    { system }: PdfPlanPorts
): Promise<PdfPlan> {
    const installed = await findLatexEngines(system, env);
    const needsUnicode = !fonts.characters.isBasic || hasOwnFonts(fonts.options);
    if (!needsUnicode && installed.pdflatex) return createPlan('pdflatex', { args: [], fonts: [] });

    const engine = chooseUnicodeEngine(installed, fonts.characters);
    if (!engine) {
        const reason = installed.pdflatex && 'Your LaTeX lacks XeLaTeX, which the characters or fonts of this note need.';
        return { args: [], fonts: [], problem: await describeMissingLatex(system, env, reason) };
    }

    let plan = createPlan(engine, await chooseFonts(engine, fonts));
    if (engine === 'xelatex' && installed.lualatex && !plan.fonts.every(isComplete)) {
        const alternative = createPlan('lualatex', await chooseFonts('lualatex', fonts));
        if (countMissing(alternative) < countMissing(plan)) plan = alternative;
    }
    const lacking = plan.fonts.find(({ script, family }) => hasWords(script) && family === undefined);
    if (!lacking) return plan;

    const { name, tag } = scriptInfo(lacking.script);
    const problem = tag && !installed.lualatex ?
        await describeMissingLatex(system, env, `Your LaTeX lacks LuaLaTeX, which ${name} text needs.`) :
        describeMissingFont(lacking, system.platform());
    return { ...plan, problem };

    function createPlan(name: LatexEngine, { args, fonts: choices }: PdfFontPlan): PdfPlan {
        const engineFile = installed[name]!;
        const program = isInPath(env, engineFile, system.pathDelimiter()) ? name : engineFile;
        return { args: [`--pdf-engine=${program}`, ...args], fonts: choices, engineFile };
    }
}

function chooseUnicodeEngine(installed: InstalledEngines, { needs }: NoteCharacters): UnicodeEngine | undefined {
    const needsFallbackFonts = needs.some(({ script }) => script === 'emoji' || scriptInfo(script).tag !== undefined);
    // XeLaTeX is faster, but only sets the text in one font.
    const order: UnicodeEngine[] = needsFallbackFonts ? ['lualatex', 'xelatex'] : ['xelatex', 'lualatex'];
    return order.find(engine => installed[engine]);
}

/** A note which loads its own font packages does not need ours. */
async function chooseFonts(engine: UnicodeEngine, request: PdfFontRequest): Promise<PdfFontPlan> {
    return loadsFontPackages(request.options) ? { args: [], fonts: [] } : FONT_CHOOSERS[engine](request);
}

function hasOwnFonts(options: PdfOptions): boolean {
    return FONT_VARIABLES.some(name => options.variables.has(name)) || loadsFontPackages(options);
}

function loadsFontPackages({ variables }: PdfOptions): boolean {
    return ['header-includes', 'documentclass'].some(name => FONT_PACKAGES.test(variables.get(name)?.value ?? ''));
}

function countMissing({ fonts }: PdfPlan): number {
    return fonts.reduce((sum, { missing }) => sum + missing.length, 0);
}

/** Adds what the plan has decided. Stored profiles do not change. */
export function applyPdfPlan(profile: PandocExportProfile, plan: PdfPlan | undefined): PandocExportProfile {
    return plan && plan.args.length > 0 ?
        { ...profile, extraArgs: [...(profile.extraArgs ?? []), ...plan.args] } :
        profile;
}
