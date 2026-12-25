import { DEFAULT_PANDOC_EXECUTABLE, QUERY_TIMEOUT_MS } from '../../core';
import { importChildProcess } from './processes';
import type { PandocPlatformInfo } from '../../core';

/** Obsidian on Windows may not find programs by their name only. */
export async function resolvePandocExecutable(
    executable: string,
    platform: PandocPlatformInfo,
    findOnWindows = findPandocWithWhere
): Promise<string> {
    if (executable !== DEFAULT_PANDOC_EXECUTABLE || platform.os !== 'windows') return executable;

    return await findOnWindows() ?? executable;
}

async function findPandocWithWhere(): Promise<string | undefined> {
    const { execFile } = await importChildProcess();

    return new Promise(resolve => {
        execFile('where.exe', ['pandoc'], { windowsHide: true, timeout: QUERY_TIMEOUT_MS }, (error, stdout) => {
            resolve(error ? undefined : firstLine(stdout));
        });
    });
}

function firstLine(text: string): string | undefined {
    return text.split(/\r?\n/).map(line => line.trim()).find(Boolean);
}
