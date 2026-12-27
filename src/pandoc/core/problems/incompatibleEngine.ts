import { findLatexEngines } from '../pdf/latexEngines';
import type { InstalledEngines } from '../pdf/latexEngines';
import type { LatexEngine } from '../pdf/pdfOptions';
import type { PandocSystemPort } from '../ports';
import type { PandocProblem, PandocProblemAction } from './types';

export interface EngineContext {
    system: Pick<PandocSystemPort, 'findProgram'>;
    env?: Record<string, string>;
    /** The engine which has made the PDF, if it is known. */
    engine?: LatexEngine;
}

type Suggestion = Pick<PandocProblem, 'actions' | 'hint'>;

const ENGINE_NAMES: Record<LatexEngine, string> = {
    pdflatex: 'pdfLaTeX',
    xelatex: 'XeLaTeX',
    lualatex: 'LuaLaTeX'
};

/**
 * The primitives of pdfTeX which XeLaTeX and LuaLaTeX of TeX Live 2026 both lack. Others, and commands
 * of packages such as `\pdfbookmark`, do not tell the engine.
 */
const PDFTEX_PRIMITIVES = 'output|objcompresslevel|m(?:in|aj)orversion|(?:ref)?x(?:form|image)|annot|info|names|' +
    'trailer|inclusionerrorlevel|protrudechars|adjustspacing|fontexpand|pkresolution|[hv]origin|interwordspaceon|' +
    'decimaldigits|imageresolution|dest|tex(?:version|revision)|suppresswarningpagegroup|colorstack|setmatrix|' +
    'save|restore|shellescape|filesize|mdfivesum|creationdate';
/** How the errors of packages and classes name an engine, and commands which only this engine has. */
const ENGINE_MARKS: Array<[engine: LatexEngine, name: RegExp, command: RegExp]> = [
    ['xelatex', /\bXe(?:La)?TeX\b/i, /\\(?:(?:Require|new)?XeTeX|TeXXeT|xeCJK)|@intercharclass/i],
    [
        'lualatex',
        /\bLua(?:\(?HB\)?)?(?:\(?La\)?)?TeX\b/i,
        /\\(?:(?:Require)?LuaTeX|directlua|luadef|luaescapestring|newcatcodetable|Umath)/i
    ],
    ['pdflatex', /\bpdf(?:La)?TeX\b/i, new RegExp(`\\\\(?:RequirePDFTeX|pdf(?:${PDFTEX_PRIMITIVES})(?![a-z]))`, 'i')]
];
/**
 * What does not say which engine is needed: names of files, the engines which are wrong or cannot
 * do something, and lists of engines in parentheses.
 */
const UNRELATED = new RegExp([
    /[^\s'"`‘“(]+\.(?:sty|cls|def|ldf|lua|tex|fd)\b/,
    /\binstead of\b[^.!\n]*/,
    /(?:\b(?:not|cannot)\b|n't\b)[^.!\n]*/,
    /\([^()\n]*\/[^()\n]*\)/
].map(({ source }) => source).join('|'), 'gi');

/** Reads from an error of LaTeX that a package or class needs another engine. */
export function findNeededEngines(output: string, engine?: LatexEngine): LatexEngine[] {
    const start = output.search(/^! /m);
    if (start < 0) return [];
    const message = output.slice(start).replace(/\s*\n\([\w-]+\)\s*/g, ' ').replace(UNRELATED, ' ');
    // After it, LaTeX quotes the note or the package, which can also write about engines.
    const [reason] = message.split(/\nl\.\d+ /);
    const named = ENGINE_MARKS
        .filter(([mark, name, command]) => mark !== engine && (name.test(reason) || command.test(message)))
        .map(([mark]) => mark);

    // Messages about the others often also name pdfTeX.
    return named.length > 1 ? named.filter(name => name !== 'pdflatex') : named;
}

export async function describeIncompatibleEngine(
    output: string,
    { system, env, engine }: EngineContext
): Promise<Omit<PandocProblem, 'details'> | undefined> {
    const needed = findNeededEngines(output, engine);
    if (needed.length === 0) return undefined;
    const installed = await findLatexEngines(system, env);
    const usable = needed.filter(name => installed[name]);
    const names = needed.map(name => ENGINE_NAMES[name]).join(' or ');

    return {
        id: 'engine-incompatible',
        title: `This export probably needs ${names}.`,
        explanation: `A LaTeX package or class which it uses does not work with ${engine ? ENGINE_NAMES[engine] : 'this engine'}.` +
            (usable.length > 0 ? '' : ` ${names} is not installed.`),
        actions: [...(usable.length > 0 ? usable.map(engineAction) : ['check-again' as const]), 'copy-details']
    };
}

/** For errors which do not say whether the engine is the reason. */
export async function suggestOtherEngine(
    actions: PandocProblemAction[] = [],
    { system, env, engine }: EngineContext
): Promise<Partial<Suggestion>> {
    const other = engine && findOtherEngine(engine, await findLatexEngines(system, env));
    return other ? {
        actions: [...actions, engineAction(other), 'copy-details'],
        hint: `If a LaTeX package is the reason, it may not work with ${ENGINE_NAMES[engine]}. ` +
            `You can try ${ENGINE_NAMES[other]}.`
    } : {};
}

/** For characters which only pdfLaTeX does not know. */
export async function suggestUnicodeEngine({ system, env }: EngineContext): Promise<Partial<Suggestion>> {
    const other = findOtherEngine('pdflatex', await findLatexEngines(system, env));
    return other ? {
        actions: [engineAction(other), 'copy-details'],
        hint: `${ENGINE_NAMES[other]} knows more characters.`
    } : {};
}

function findOtherEngine(engine: LatexEngine, installed: InstalledEngines): LatexEngine | undefined {
    return (['xelatex', 'lualatex'] as const).find(name => name !== engine && installed[name]);
}

function engineAction(engine: LatexEngine) {
    return `use-${engine}` as const;
}
