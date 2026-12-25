import type { PandocPlatformInfo } from '../../core';

interface ProcessHost {
    process?: {
        env?: Record<string, string | undefined>;
        kill?: (pid: number, signal: string) => boolean;
        platform?: string;
    };
}

const OPERATING_SYSTEMS: Record<string, PandocPlatformInfo['os']> = {
    darwin: 'mac',
    linux: 'linux',
    win32: 'windows'
};

const PANDOC_ENV_DEFAULTS: Partial<Record<PandocPlatformInfo['os'], Record<string, string>>> = {
    // Programs which are started from the Dock do not get the PATH of the shell.
    mac: { PATH: '/opt/homebrew/bin:/usr/local/bin:/Library/TeX/texbin:${PATH}' },
    windows: { TEXINPUTS: '${pluginDir}/textemplate/;' }
};

/** Variables for Pandoc which only this platform needs, as templates. */
export function getPandocPlatformEnvDefaults({ os }: PandocPlatformInfo): Record<string, string> {
    return PANDOC_ENV_DEFAULTS[os] ?? {};
}

export function getPlatformInfo(): PandocPlatformInfo {
    return { os: OPERATING_SYSTEMS[getProcess()?.platform ?? ''] ?? 'unknown' };
}

export function getProcessEnv(): Record<string, string> {
    const entries = Object.entries(getProcess()?.env ?? {})
        .filter((entry): entry is [string, string] => entry[1] !== undefined);
    return Object.fromEntries(entries);
}

/** Ends all processes of a group. Windows has no such groups. */
export function killProcessGroup(groupId: number): void {
    try {
        getProcess()?.kill?.(-groupId, 'SIGTERM');
    } catch {
        // They have ended by themselves.
    }
}

function getProcess(): ProcessHost['process'] {
    return (globalThis as typeof globalThis & ProcessHost).process;
}
