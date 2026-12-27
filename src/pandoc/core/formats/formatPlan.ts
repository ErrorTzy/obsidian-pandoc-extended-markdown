import { withoutRemovedArgs } from '../args/argRows';
import { renderExportTemplate } from '../templates/template';
import { readNoteText } from '../utils/noteText';
import { inferTargetFormat } from './targetFormat';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';

export interface FormatPlanRequest {
    profile: ExportProfile;
    variables: ExportVariables;
    /** The text of the note, if it is known. */
    source?: string;
    /** The Word file with the look of documents, if it could be made. */
    wordTemplate?: string;
    /** Of the installed Pandoc, if it is known. */
    pandocVersion?: string;
}

/** What a type of file needs, so that it looks right and nothing is downloaded. */
export interface FormatPlan {
    /** What the export adds to the options of the preset, as templates. */
    args: string[];
    /** Whether Obsidian draws the formulas after Pandoc has written the file. */
    drawsMath: boolean;
}

/** Holds the files of reveal.js in a folder with this name, like the package which Pandoc would download. */
export const REVEAL_FOLDER = 'reveal.js';
export const WEB_RESOURCES = '${pluginDir}/web';
export const SLIDE_FILTER = '${luaFilterDir}/SlideTables.lua';

const HTML_FORMATS = ['html', 'html5', 'html4'];
const MATH_OPTION = /^--(?:mathjax|mathml|webtex|katex|gladtex|math-method)(?:=|$)/;
/** Pandoc 3.11 has renamed the option, and warns of the old name. The user may have removed either one. */
const MATHML_OPTION = '--math-method=mathml';
const OLD_MATHML_OPTION = '--mathml';
const MATH_METHOD_VERSION = [3, 11];
const DEFAULTS_OPTION = /^(?:-d|--defaults)/;
const INDENTED_LINE = /^(?: {4}|\t)/m;
/** A row between `|`, or a line of dashes. Spaces are in one place only, so that a long line of them is read once. */
const TABLE_LINE = /^[ \t]*(?:\|.*\|[ \t]*$|(?:[+|][ \t]*)?:?-{3,})/m;

/** Decides it, or returns nothing if the preset has all it needs. The user’s own options always win. */
export function planFormat(request: FormatPlanRequest): FormatPlan | undefined {
    const { profile, variables, source, wordTemplate } = request;
    if (profile.type !== 'pandoc') return undefined;
    const args = profile.extraArgs ?? [];
    // Such a file can decide the same, and options would win over it.
    if (args.some(arg => DEFAULTS_OPTION.test(arg))) return undefined;

    const format = inferTargetFormat(renderExportTemplate(profile.to, variables));
    const plan: FormatPlan = { args: [], drawsMath: false };
    if (HTML_FORMATS.includes(format) || format === 'revealjs') {
        if (mayHaveMath(source) && !args.some(arg => MATH_OPTION.test(arg))) {
            const removed = findRemovedMath(profile);
            // A removed option keeps the name which it had then, so that it stays removed.
            plan.args.push(removed ?? (hasMathMethod(request.pandocVersion) ? MATHML_OPTION : OLD_MATHML_OPTION));
            plan.drawsMath = removed === undefined;
        }
    }
    if (format === 'revealjs' && isOneFile(args) && !args.some(arg => /revealjs-url|highlightjs/.test(arg))) {
        plan.args.push('--variable', `revealjs-url=${REVEAL_FOLDER}`, '--resource-path', WEB_RESOURCES);
    }
    // A data folder of the user can have a `reference.docx`, over which the option would win.
    if (format === 'docx' && wordTemplate && !hasOption(args, '--reference-doc') && !hasOption(args, '--data-dir')) {
        plan.args.push('--reference-doc', wordTemplate);
    }
    if (format === 'pptx' && source !== undefined && hasCodeAndTable(source)) {
        plan.args.push('--lua-filter', SLIDE_FILTER);
    }
    return plan.args.length > 0 ? plan : undefined;
}

export function applyFormatPlan(profile: PandocExportProfile, plan: FormatPlan | undefined): PandocExportProfile {
    return plan ?
        { ...profile, extraArgs: [...(profile.extraArgs ?? []), ...withoutRemovedArgs(plan.args, profile.withoutArgs)] } :
        profile;
}

/** Without the text of the note, it can have formulas. */
function mayHaveMath(source: string | undefined): boolean {
    return source === undefined || /\$|\\[([]|\\begin\{/.test(source);
}

function findRemovedMath({ withoutArgs }: PandocExportProfile): string | undefined {
    return [MATHML_OPTION, OLD_MATHML_OPTION].find(option => withoutRemovedArgs([option], withoutArgs).length === 0);
}

/** Without a version, Pandoc is taken for as new as the manual of the plugin. */
function hasMathMethod(version: string | undefined): boolean {
    if (version === undefined) return true;
    const [major, minor = 0] = version.split('.').map(part => parseInt(part, 10));
    return major > MATH_METHOD_VERSION[0] || (major === MATH_METHOD_VERSION[0] && minor >= MATH_METHOD_VERSION[1]);
}

/** A guess from the text, so that the filter is not added to every note. Code may also be an indented block. */
function hasCodeAndTable(source: string): boolean {
    const { codeBlocks, prose } = readNoteText(source);
    return (codeBlocks.length > 0 || INDENTED_LINE.test(prose)) && TABLE_LINE.test(prose);
}

function isOneFile(args: string[]): boolean {
    return args.some(arg => /^--(?:embed-resources|self-contained)(?:=true)?$/.test(arg));
}

function hasOption(args: string[], option: string): boolean {
    return args.some(arg => arg === option || arg.startsWith(`${option}=`));
}
