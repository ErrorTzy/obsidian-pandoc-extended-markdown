import type { PandocProcessOptions, PandocRunResult } from './export/types';
import type { PandocSystemPort } from './ports';

export interface PandocCallOptions extends PandocProcessOptions {
    /** As in the settings. Pandoc from `PATH` if it is empty. */
    pandocPath?: string;
}

export const DEFAULT_PANDOC_EXECUTABLE = 'pandoc';

/** For calls which only ask Pandoc something. Without a limit, a dialog would wait for ever. */
export const QUERY_TIMEOUT_MS = 15_000;

export function runPandoc(
    system: Pick<PandocSystemPort, 'runProcess'>,
    args: string[],
    { pandocPath, ...options }: PandocCallOptions
): Promise<PandocRunResult> {
    return system.runProcess({ executable: normalizePandocExecutable(pandocPath), args, ...options });
}

/** The version of the installed Pandoc, or nothing if there is none. */
export async function findPandocVersion(
    system: Pick<PandocSystemPort, 'runProcess'>,
    options: PandocCallOptions
): Promise<string | undefined> {
    const result = await runPandoc(system, ['--version'], { timeoutMs: QUERY_TIMEOUT_MS, ...options });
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
