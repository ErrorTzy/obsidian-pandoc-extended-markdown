import { withoutRemovedArgs } from '../args/argRows';
import { renderExportTemplate } from '../templates/template';
import { inferTargetFormat } from './targetFormat';
import type { ExportProfile, ExportVariables, PandocExportProfile } from '../export/types';

export interface FormatPlanRequest {
    profile: ExportProfile;
    variables: ExportVariables;
    /** The text of the note, if it is known. */
    source?: string;
    /** The Word file with the look of documents, if it could be made. */
    wordTemplate?: string;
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
const DEFAULTS_OPTION = /^(?:-d|--defaults)/;
const CODE_BLOCK = /^(?: {0,3}(?:```|~~~)| {4}|\t)/m;
const TABLE_LINE = /^[ \t]*(?:\|.*\||[+|]?[ \t]*:?-{3,}.*)[ \t]*$/m;

/** Decides it, or returns nothing if the preset has all it needs. The user’s own options always win. */
export function planFormat({ profile, variables, source, wordTemplate }: FormatPlanRequest): FormatPlan | undefined {
    if (profile.type !== 'pandoc') return undefined;
    const args = profile.extraArgs ?? [];
    // Such a file can decide the same, and options would win over it.
    if (args.some(arg => DEFAULTS_OPTION.test(arg))) return undefined;

    const format = inferTargetFormat(renderExportTemplate(profile.to, variables));
    const plan: FormatPlan = { args: [], drawsMath: false };
    if (HTML_FORMATS.includes(format) || format === 'revealjs') {
        if (mayHaveMath(source) && !args.some(arg => MATH_OPTION.test(arg))) plan.args.push('--mathml');
    }
    if (format === 'revealjs' && isOneFile(args) && !args.some(arg => /revealjs-url|highlightjs/.test(arg))) {
        plan.args.push('--variable', `revealjs-url=${REVEAL_FOLDER}`, '--resource-path', WEB_RESOURCES);
    }
    if (format === 'docx' && wordTemplate && !hasOption(args, '--reference-doc')) {
        plan.args.push('--reference-doc', wordTemplate);
    }
    if (format === 'pptx' && source !== undefined && CODE_BLOCK.test(source) && TABLE_LINE.test(source)) {
        plan.args.push('--lua-filter', SLIDE_FILTER);
    }
    plan.drawsMath = plan.args.includes('--mathml');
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

function isOneFile(args: string[]): boolean {
    return args.some(arg => /^--(?:embed-resources|self-contained)(?:=true)?$/.test(arg));
}

function hasOption(args: string[], option: string): boolean {
    return args.some(arg => arg === option || arg.startsWith(`${option}=`));
}
