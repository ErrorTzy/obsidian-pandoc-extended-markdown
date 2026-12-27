import { getPlatformInfo, getProcessEnv, signalProcessGroup } from './environment';
import { loadDesktopModule } from './nodeModule';
import type {
    PandocProcessOptions,
    PandocRunRequest,
    PandocRunResult,
    PandocShellRequest
} from '../../core';

type ChildProcessModule = typeof import('child_process');
type ChildProcess = import('child_process').ChildProcess;
type RunningProcess = import('child_process').ChildProcessWithoutNullStreams;
type SpawnOptions = import('child_process').SpawnOptionsWithoutStdio;

const CANCELLED = 'Cancelled.';
/**
 * Pandoc only removes its temporary files if it is interrupted, as with Ctrl+C in a terminal. Programs
 * which go on after that are told to end, and at last ended without being asked.
 */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGKILL'];
/** The time which the programs have after each of these signals. */
const STOP_PATIENCE_MS = 1000;

export function runProcess(request: PandocRunRequest): Promise<PandocRunResult> {
    return run(request, request.executable, request.args, false);
}

export function runShellCommand(request: PandocShellRequest): Promise<PandocRunResult> {
    return run(request, request.command, [], true);
}

async function run(
    { cwd, env, signal, timeoutMs }: PandocProcessOptions,
    command: string,
    args: string[],
    shell: boolean
): Promise<PandocRunResult> {
    const childProcess = loadDesktopModule('child_process');
    if (signal?.aborted) return { ok: false, stdout: '', stderr: '', error: CANCELLED };

    const options: SpawnOptions = {
        cwd,
        env: mergeProcessEnv(env),
        shell,
        detached: hasProcessGroups(),
        // Else Windows opens a console window for each program, which takes the focus.
        windowsHide: true
    };
    try {
        return await waitForProcess(childProcess, childProcess.spawn(command, args, options), { signal, timeoutMs });
    } catch (error) {
        // Node refuses some calls before it starts anything, such as a `.cmd` file on Windows.
        return { ok: false, stdout: '', stderr: '', error: error instanceof Error ? error.message : String(error) };
    }
}

/** Collects what a process writes until it ends or is stopped. */
function waitForProcess(
    childProcess: ChildProcessModule,
    child: RunningProcess,
    { signal, timeoutMs }: Pick<PandocProcessOptions, 'signal' | 'timeoutMs'>
): Promise<PandocRunResult> {
    return new Promise(resolve => {
        let stdout = '';
        let stderr = '';
        let stopReason: string | undefined;
        const stop = (reason: string) => {
            if (stopReason) return;
            stopReason = reason;
            stopProcessTree(childProcess, child);
        };
        const cancel = () => stop(CANCELLED);
        const timer = timeoutMs === undefined ? undefined :
            window.setTimeout(() => stop(`Stopped after ${timeoutMs / 1000} seconds.`), timeoutMs);
        const finish = (ok: boolean, error?: string) => {
            window.clearTimeout(timer);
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
 * own group can be stopped together with them.
 */
function stopProcessTree({ spawn }: ChildProcessModule, child: ChildProcess): void {
    if (child.pid === undefined) return;
    if (hasProcessGroups()) {
        stopProcessGroup(child.pid, STOP_SIGNALS);
    } else {
        // Windows has no signals. Node can only end programs there, and Pandoc then leaves its files.
        spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true })
            .on('error', () => child.kill());
    }
}

/** Sends the first signal, and the next one to those which are still there after a while. */
function stopProcessGroup(groupId: number, [signal, ...harder]: string[]): void {
    if (signalProcessGroup(groupId, signal) && harder.length > 0) {
        window.setTimeout(() => stopProcessGroup(groupId, harder), STOP_PATIENCE_MS);
    }
}

function hasProcessGroups(): boolean {
    return getPlatformInfo().os !== 'windows';
}

function mergeProcessEnv(env?: Record<string, string>): Record<string, string> | undefined {
    return env && { ...getProcessEnv(), ...env };
}
