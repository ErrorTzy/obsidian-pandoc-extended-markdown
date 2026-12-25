import { getProcessEnv } from './environment';
import { importDesktopModule } from './nodeModule';
import type { PandocRunRequest, PandocRunResult, PandocShellRequest } from '../../core';

type ChildProcessModule = typeof import('child_process');

export async function runProcess(request: PandocRunRequest): Promise<PandocRunResult> {
    const { spawn } = await importChildProcess();

    return new Promise(resolve => {
        const child = spawn(request.executable, request.args, {
            cwd: request.cwd,
            env: mergeProcessEnv(request.env),
            shell: false
        });
        let stdout = '';
        let stderr = '';

        // Without an encoding, a character which is split between two chunks would be lost.
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
            stdout += chunk;
        });
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
            stderr += chunk;
        });
        // Node may report both events for one process. Then the first one counts.
        child.on('error', error => resolve({ ok: false, stdout, stderr, error: error.message }));
        child.on('close', exitCode => resolve({ ok: exitCode === 0, stdout, stderr }));

        child.stdin.end();
    });
}

export async function runShellCommand(request: PandocShellRequest): Promise<PandocRunResult> {
    const { exec } = await importChildProcess();

    return new Promise(resolve => {
        exec(request.command, {
            cwd: request.cwd,
            env: mergeProcessEnv(request.env)
        }, (error, stdout, stderr) => {
            resolve({ ok: !error, stdout, stderr, error: error?.message });
        });
    });
}

export function importChildProcess(): Promise<ChildProcessModule> {
    return importDesktopModule<ChildProcessModule>('child_process');
}

function mergeProcessEnv(env?: Record<string, string>): Record<string, string> | undefined {
    return env && { ...getProcessEnv(), ...env };
}
