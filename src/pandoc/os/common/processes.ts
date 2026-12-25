import { getPlatformInfo, getProcessEnv, killProcessGroup } from './environment';
import { importDesktopModule } from './nodeModule';
import type {
    PandocProcessOptions,
    PandocRunRequest,
    PandocRunResult,
    PandocShellRequest
} from '../../core';

type ChildProcessModule = typeof import('child_process');
type ChildProcess = import('child_process').ChildProcess;
type SpawnOptions = import('child_process').SpawnOptionsWithoutStdio;

const CANCELLED = 'Cancelled.';

export function runProcess(request: PandocRunRequest): Promise<PandocRunResult> {
    return run(request, request.executable, request.args, false);
}

export function runShellCommand(request: PandocShellRequest): Promise<PandocRunResult> {
    return run(request, request.command, [], true);
}

export function importChildProcess(): Promise<ChildProcessModule> {
    return importDesktopModule<ChildProcessModule>('child_process');
}

async function run(
    { cwd, env, signal, timeoutMs }: PandocProcessOptions,
    command: string,
    args: string[],
    shell: boolean
): Promise<PandocRunResult> {
    const childProcess = await importChildProcess();
    if (signal?.aborted) return { ok: false, stdout: '', stderr: '', error: CANCELLED };

    return new Promise(resolve => {
        const options: SpawnOptions = { cwd, env: mergeProcessEnv(env), shell, detached: hasProcessGroups() };
        const child = childProcess.spawn(command, args, options);
        let stdout = '';
        let stderr = '';
        let stopReason: string | undefined;
        const stop = (reason: string) => {
            stopReason ??= reason;
            killProcessTree(childProcess, child);
        };
        const cancel = () => stop(CANCELLED);
        const timer = timeoutMs === undefined ? undefined :
            globalThis.setTimeout(() => stop(`Stopped after ${timeoutMs / 1000} seconds.`), timeoutMs);
        const finish = (ok: boolean, error?: string) => {
            globalThis.clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
            resolve({ ok: ok && !stopReason, stdout, stderr, error: stopReason ?? error });
        };

        signal?.addEventListener('abort', cancel);
        // Without an encoding, a character which is split between two chunks would be lost.
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
            stdout += chunk;
        });
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
            stderr += chunk;
        });
        // Node may report both events for one process. Then the first one counts.
        child.on('error', error => finish(false, error.message));
        child.on('close', exitCode => finish(exitCode === 0));

        child.stdin.end();
    });
}

/**
 * Pandoc starts other programs, like LaTeX, which would go on without it. A process which leads its
 * own group can be ended together with them.
 */
function killProcessTree({ spawn }: ChildProcessModule, child: ChildProcess): void {
    if (child.pid === undefined) return;
    if (hasProcessGroups()) {
        killProcessGroup(child.pid);
    } else {
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true })
            .on('error', () => child.kill());
    }
}

function hasProcessGroups(): boolean {
    return getPlatformInfo().os !== 'windows';
}

function mergeProcessEnv(env?: Record<string, string>): Record<string, string> | undefined {
    return env && { ...getProcessEnv(), ...env };
}
