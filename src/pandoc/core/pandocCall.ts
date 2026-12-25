import type { PandocRunRequest, PandocRunResult } from './export/types';
import type { PandocSystemPort } from './ports';

export interface PandocCallOptions {
    /** As in the settings. Pandoc from `PATH` if it is empty. */
    pandocPath?: string;
    env?: Record<string, string>;
    cwd?: string;
}

export const DEFAULT_PANDOC_EXECUTABLE = 'pandoc';

export function runPandoc(
    system: Pick<PandocSystemPort, 'runProcess'>,
    args: string[],
    { pandocPath, env, cwd }: PandocCallOptions
): Promise<PandocRunResult> {
    const request: PandocRunRequest = { executable: normalizePandocExecutable(pandocPath), args, cwd, env };
    return system.runProcess(request);
}

/** The version of the installed Pandoc, or nothing if there is none. */
export async function findPandocVersion(
    system: Pick<PandocSystemPort, 'runProcess'>,
    options: PandocCallOptions
): Promise<string | undefined> {
    const result = await runPandoc(system, ['--version'], options);
    return result.ok ? parsePandocVersion(result.stdout) : undefined;
}

export function normalizePandocExecutable(pandocPath = ''): string {
    const path = pandocPath.trim();
    const [, , unquoted] = /^(["'])(.*)\1$/.exec(path) ?? [];

    return (unquoted ?? path) || DEFAULT_PANDOC_EXECUTABLE;
}

export function parsePandocVersion(stdout: string): string | undefined {
    return /^pandoc(?:\.exe)?\s+(\d+(?:\.\d+){0,3}(?:[-+]\S+)?)/i.exec(stdout.trim())?.[1];
}
