import type { PandocProcessOptions, PandocRunResult } from './export/types';
import type { PandocSystemPort } from './ports';

export interface PandocCallOptions extends PandocProcessOptions {
    /** As in the settings. Pandoc from `PATH` if it is empty. */
    pandocPath?: string;
}

export const DEFAULT_PANDOC_EXECUTABLE = 'pandoc';

/** For calls which only ask Pandoc something. Without a limit, a dialog would wait for ever. */
export const QUERY_TIMEOUT_MS = 15_000;

export interface InstalledPandoc {
    path: string;
    version: string;
}

export type PandocCaller = Pick<PandocSystemPort, 'findProgram' | 'runProcess'>;

export async function runPandoc(
    system: PandocCaller,
    args: string[],
    { pandocPath, ...options }: PandocCallOptions
): Promise<PandocRunResult> {
    const executable = await locatePandoc(system, { pandocPath, ...options });
    if (!executable) return { ok: false, stdout: '', stderr: '', error: 'Pandoc was not found.', isMissing: true };

    return system.runProcess({ executable, args, ...options });
}

/**
 * The file of Pandoc. If there is none where the settings say, for example after an update, it is
 * the one which is installed.
 */
export async function locatePandoc(
    system: Pick<PandocSystemPort, 'findProgram'>,
    { pandocPath, env }: PandocCallOptions
): Promise<string | undefined> {
    const configured = normalizePandocExecutable(pandocPath);

    return await system.findProgram(configured, env?.PATH) ??
        (configured === DEFAULT_PANDOC_EXECUTABLE ? undefined : system.findProgram(DEFAULT_PANDOC_EXECUTABLE, env?.PATH));
}

export async function findPandoc(
    system: PandocCaller,
    options: PandocCallOptions
): Promise<InstalledPandoc | undefined> {
    const path = await locatePandoc(system, options);
    const version = path && await findPandocVersion(system, { ...options, pandocPath: path });
    return version ? { path, version } : undefined;
}

/** The version of the installed Pandoc, or nothing if there is none. */
export async function findPandocVersion(
    system: PandocCaller,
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
