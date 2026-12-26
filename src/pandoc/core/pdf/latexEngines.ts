import { dirname } from '../utils/pathUtils';
import type { PandocSystemPort } from '../ports';
import type { LatexEngine } from './pdfOptions';

const LATEX_ENGINES: LatexEngine[] = ['pdflatex', 'xelatex', 'lualatex'];

/** The programs of LaTeX which are installed, and their files. */
export type InstalledEngines = Partial<Record<LatexEngine, string>>;

export async function findLatexEngines(
    system: Pick<PandocSystemPort, 'findProgram'>,
    env: Record<string, string> = {}
): Promise<InstalledEngines> {
    const files = await Promise.all(LATEX_ENGINES.map(engine => system.findProgram(engine, env.PATH)));

    return Object.fromEntries(LATEX_ENGINES.flatMap((engine, index) => files[index] ? [[engine, files[index]]] : []));
}

/**
 * Adds the folder of a program to `PATH`. After an installation, the environment of Obsidian is
 * still the old one, and LaTeX has to find its other programs too.
 */
export function withProgramFolder(
    env: Record<string, string>,
    programFile: string,
    pathDelimiter: string
): Record<string, string> {
    return isInPath(env, programFile, pathDelimiter) ?
        env :
        { ...env, PATH: [env.PATH, dirname(programFile)].join(pathDelimiter) };
}

/** Also true if `PATH` is not known. */
export function isInPath(env: Record<string, string>, programFile: string, pathDelimiter: string): boolean {
    const folder = dirname(programFile);
    return !folder || env.PATH === undefined || env.PATH.split(pathDelimiter).includes(folder);
}
