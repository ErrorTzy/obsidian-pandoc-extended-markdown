import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { runProcess, runShellCommand } from '../../../src/pandoc/os/common/processes';
import { fakeNodeModules, restoreNodeModules } from './desktopFixture';

const realPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;

afterEach(() => {
    restoreNodeModules();
    Object.defineProperty(process, 'platform', realPlatform);
    jest.restoreAllMocks();
    jest.useRealTimers();
});

describe('how programs are started', () => {
    it('opens no console window on Windows', async () => {
        const { spawn, children } = fakeChildProcess();

        const process = runProcess({ executable: 'pandoc', args: ['--version'] });
        const shell = runShellCommand({ command: 'man pandoc | col -b' });
        await startOf(children, 2);
        children.forEach(child => child.emit('close', 0));
        await Promise.all([process, shell]);

        expect(spawn).toHaveBeenCalledWith('pandoc', ['--version'], expect.objectContaining({ windowsHide: true }));
        expect(spawn).toHaveBeenCalledWith('man pandoc | col -b', [], expect.objectContaining({ windowsHide: true }));
    });
});

describe('how a run is stopped', () => {
    /** Starts a run with a fake program, and stops it. */
    async function stopRun(children: FakeChild[]) {
        const cancellation = new AbortController();
        const run = runProcess({ executable: 'pandoc', args: [], signal: cancellation.signal });
        await startOf(children);
        cancellation.abort();

        return run;
    }

    it('interrupts the programs first, so that Pandoc removes its files, and ends them if they go on', async () => {
        jest.useFakeTimers();
        const { children } = fakeChildProcess();
        const kill = jest.spyOn(process, 'kill').mockReturnValue(true);

        const run = stopRun(children);
        await startOf(children);
        await Promise.resolve();
        expect(kill.mock.calls).toEqual([[-4000, 'SIGINT']]);

        jest.advanceTimersByTime(1000);
        expect(kill.mock.calls).toEqual([[-4000, 'SIGINT'], [-4000, 'SIGTERM']]);

        jest.advanceTimersByTime(1000);
        expect(kill.mock.calls).toEqual([[-4000, 'SIGINT'], [-4000, 'SIGTERM'], [-4000, 'SIGKILL']]);

        jest.advanceTimersByTime(10_000);
        expect(kill).toHaveBeenCalledTimes(3);
        children[0].emit('close', null);
        await expect(run).resolves.toEqual({ ok: false, stdout: '', stderr: '', error: 'Cancelled.' });
    });

    it('sends nothing more once all programs have ended', async () => {
        jest.useFakeTimers();
        const { children } = fakeChildProcess();
        const kill = jest.spyOn(process, 'kill').mockReturnValueOnce(true).mockImplementation(() => {
            throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' });
        });

        const run = stopRun(children);
        await startOf(children);
        await Promise.resolve();
        children[0].emit('close', null);
        await run;
        jest.advanceTimersByTime(10_000);

        // The second signal found nobody.
        expect(kill.mock.calls).toEqual([[-4000, 'SIGINT'], [-4000, 'SIGTERM']]);
    });

    it('stops a run only once', async () => {
        jest.useFakeTimers();
        const { children } = fakeChildProcess();
        const kill = jest.spyOn(process, 'kill').mockReturnValue(true);
        const cancellation = new AbortController();
        const run = runProcess({ executable: 'pandoc', args: [], signal: cancellation.signal, timeoutMs: 500 });
        await startOf(children);

        cancellation.abort();
        jest.advanceTimersByTime(500);

        expect(kill.mock.calls).toEqual([[-4000, 'SIGINT']]);
        children[0].emit('close', null);
        await expect(run).resolves.toMatchObject({ ok: false, error: 'Cancelled.' });
    });

    it('ends the programs on Windows, which cannot interrupt them', async () => {
        Object.defineProperty(process, 'platform', { ...realPlatform, value: 'win32' });
        const { spawn, children } = fakeChildProcess();
        const kill = jest.spyOn(process, 'kill').mockReturnValue(true);

        const run = stopRun(children);
        await startOf(children, 2);

        expect(spawn).toHaveBeenLastCalledWith('taskkill', ['/pid', '4000', '/t', '/f'], { windowsHide: true });
        expect(spawn.mock.calls[0][2]).toMatchObject({ detached: false });
        expect(kill).not.toHaveBeenCalled();

        // Without `taskkill`, at least Pandoc itself is ended.
        children[1].emit('error', new Error('spawn taskkill ENOENT'));
        expect(children[0].kill).toHaveBeenCalledTimes(1);
        children[0].emit('close', null);
        await expect(run).resolves.toMatchObject({ ok: false, error: 'Cancelled.' });
    });
});

type FakeChild = ReturnType<typeof createFakeChild>;

/** Replaces the module of Node, so that no program is started. Each `spawn` adds a child. */
function fakeChildProcess() {
    const children: FakeChild[] = [];
    const spawn = jest.fn((..._call: unknown[]) => {
        children.push(createFakeChild(4000 + children.length));
        return children[children.length - 1];
    });
    fakeNodeModules({ child_process: { spawn } });

    return { spawn, children };
}

function createFakeChild(pid: number) {
    return Object.assign(new EventEmitter(), {
        pid,
        stdin: new PassThrough(),
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        kill: jest.fn()
    });
}

/** A run starts its program a moment after the call. */
async function startOf(children: FakeChild[], count = 1): Promise<void> {
    while (children.length < count) await Promise.resolve();
}
