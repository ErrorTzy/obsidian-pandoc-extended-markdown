import type { PandocPlatformInfo } from '../../core';

interface ProcessHost {
    process?: {
        env?: Record<string, string | undefined>;
        getuid?: () => number;
        kill?: (pid: number, signal: string | number) => boolean;
        pid?: number;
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
    windows: { TEXINPUTS: '${pluginDir}/textemplate/;${TEXINPUTS}' }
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

/** Sends a signal to all processes of a group, and says whether there are any. Windows has no such groups. */
export function signalProcessGroup(groupId: number, signal: string): boolean {
    try {
        return getProcess()?.kill?.(-groupId, signal) ?? false;
    } catch {
        // They have ended by themselves.
        return false;
    }
}

export function getProcessId(): number | undefined {
    return getProcess()?.pid;
}

/** Whether a process has this ID, be it of this user or of another one. */
export function isProcessRunning(processId: number): boolean {
    try {
        return getProcess()?.kill?.(processId, 0) ?? false;
    } catch (error) {
        // A process of another user cannot be asked, but it is there.
        return (error as { code?: string }).code !== 'ESRCH';
    }
}

/** The number of the user, which Windows does not have. */
export function getUserId(): number | undefined {
    return getProcess()?.getuid?.();
}

/** Mobile has no process of Node. */
function getProcess(): ProcessHost['process'] {
    return (window as ProcessHost).process;
}
