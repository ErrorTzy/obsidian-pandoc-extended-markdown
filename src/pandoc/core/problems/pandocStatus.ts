import { findPandoc, normalizePandocExecutable } from '../pandocCall';
import { findLatexEngines } from '../pdf/latexEngines';
import { describeMissingLatex, describeMissingPandoc } from './installGuides';
import type { PandocCallOptions } from '../pandocCall';
import type { InstalledEngines } from '../pdf/latexEngines';
import type { PandocPlatformInfo, PandocSystemPort } from '../ports';
import type { PandocProblem } from './types';

/** What the settings say about a program. */
export interface ProgramStatus {
    /** Nothing if it is missing. */
    text?: string;
    /** The next step if it is missing. */
    problem?: PandocProblem;
}

export interface PandocStatus {
    pandoc: ProgramStatus;
    latex: ProgramStatus;
}

export async function checkPandocStatus(
    system: Pick<PandocSystemPort, 'findProgram' | 'platform' | 'readText' | 'runProcess'>,
    options: PandocCallOptions
): Promise<PandocStatus> {
    const [pandoc, engines] = await Promise.all([findPandoc(system, options), findLatexEngines(system, options.env)]);
    const configured = normalizePandocExecutable(options.pandocPath);
    // Without a folder, the name can stand for any file.
    const isElsewhere = pandoc && /[\\/]/.test(configured) && !isSamePath(pandoc.path, configured, system.platform().os);
    const latexText = describeEngines(engines);

    return {
        pandoc: pandoc ? {
            text: `${isElsewhere ? `There is no Pandoc at ${configured}. Instead, the export uses version` : 'Version'} ` +
                `${pandoc.version} (${pandoc.path}).`
        } : { problem: await describeMissingPandoc(system, options.env) },
        latex: latexText ?
            { text: latexText } :
            { problem: await describeMissingLatex(system, options.env) }
    };
}

/** Windows adds `.exe` to the name of a program, and does not care about the case. */
function isSamePath(path: string, other: string, os: PandocPlatformInfo['os']): boolean {
    if (os !== 'windows') return path === other;
    const normalize = (text: string) => text.toLowerCase().replace(/\.exe$/, '');
    return normalize(path) === normalize(other);
}

function describeEngines({ pdflatex, xelatex, lualatex }: InstalledEngines): string | undefined {
    const unicode = [xelatex && 'XeLaTeX', lualatex && 'LuaLaTeX'].filter(Boolean).join(' or ');
    if (pdflatex && unicode) return `Made with pdfLaTeX, or with ${unicode} if a note has characters which need it.`;
    if (unicode) return `Made with ${unicode}.`;
    return pdflatex && 'Made with pdfLaTeX. Notes with characters such as Chinese also need XeLaTeX, which was not found.';
}
