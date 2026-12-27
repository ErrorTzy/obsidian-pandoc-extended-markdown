import * as fs from 'node:fs';
import {
    existsSync, linkSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DesktopPandocSystem } from '../../../src/pandoc/os/common/desktopSystem';
import { getPandocPlatformEnvDefaults } from '../../../src/pandoc/os/common/environment';
import { fakeNodeModules, restoreNodeModules } from './desktopFixture';

describe('DesktopPandocSystem', () => {
    const system = new DesktopPandocSystem();
    let dir: string;

    beforeEach(() => {
        dir = realpathSync(mkdtempSync(join(tmpdir(), 'pandoc-system-')));
    });

    afterEach(() => {
        restoreNodeModules();
        rmSync(dir, { recursive: true, force: true });
    });

    afterAll(() => system.dispose());

    it('writes, reads and removes files', async () => {
        const path = `${dir}/new/folder/note.html`;
        expect(await system.exists(path)).toBe(false);

        await system.writeFile(path, 'é');
        expect(await system.exists(path)).toBe(true);
        expect(await system.readText(path)).toBe('é');
        expect(await system.readBinary(path)).toEqual(new Uint8Array([0xc3, 0xa9]));

        await system.remove(`${dir}/new`);
        expect(await system.exists(path)).toBe(false);
    });

    it('puts a file in the place of another one', async () => {
        await system.writeFile(`${dir}/note.html`, 'old');
        await system.writeFile(`${dir}/note.html.tmp`, 'new');
        await system.renameFile(`${dir}/note.html.tmp`, `${dir}/note.html`);

        expect(await system.readText(`${dir}/note.html`)).toBe('new');
        expect(await system.exists(`${dir}/note.html.tmp`)).toBe(false);
    });

    it('tells the size of a file and when it changed', async () => {
        await system.writeFile(`${dir}/note.md`, 'é');
        const stat = await system.statFile(`${dir}/note.md`);
        expect(stat?.size).toBe(2);
        expect(Math.abs(Date.now() - stat!.modified)).toBeLessThan(60_000);
        expect(await system.statFile(`${dir}/missing.md`)).toBeUndefined();
    });

    it('knows a file by all of its paths', async () => {
        await system.writeFile(`${dir}/a/note.md`, 'note');
        await system.writeFile(`${dir}/a/copy.md`, 'note');
        symlinkSync(`${dir}/a`, `${dir}/folder-link`);
        symlinkSync(`${dir}/a/note.md`, `${dir}/file-link.md`);
        linkSync(`${dir}/a/note.md`, `${dir}/hard-link.md`);

        for (const path of ['a/note.md', 'folder-link/note.md', 'file-link.md', 'hard-link.md']) {
            expect(await system.isSameFile(`${dir}/${path}`, `${dir}/a/note.md`)).toBe(true);
        }
        for (const path of ['a/copy.md', 'a/missing.md']) {
            expect(await system.isSameFile(`${dir}/${path}`, `${dir}/a/note.md`)).toBe(false);
            expect(await system.isSameFile(`${dir}/a/note.md`, `${dir}/${path}`)).toBe(false);
        }
        expect(await system.isSameFile(`${dir}/missing.md`, `${dir}/missing.md`)).toBe(false);
    });

    // Every value of an option may be a path, also a text which is longer than a file name can be.
    it('does not take for the same file what the file system cannot look up', async () => {
        await system.writeFile(`${dir}/note.md`, 'note');
        const tooLong = `${dir}/${'a'.repeat(300)}`;

        expect(await system.isSameFile(tooLong, `${dir}/note.md`)).toBe(false);
        expect(await system.isSameFile(`${dir}/note.md`, tooLong)).toBe(false);
        expect(await system.isSameFile(`${dir}/a\0b`, `${dir}/note.md`)).toBe(false);
    });

    it('creates the folder of a file', async () => {
        await system.ensureParentDir(`${dir}/a/b/note.html`);

        expect(await system.exists(`${dir}/a/b`)).toBe(true);
        expect(await system.exists(`${dir}/a/b/note.html`)).toBe(false);
    });

    it('finds programs which can be run', async () => {
        writeFileSync(`${dir}/tool`, '#!/bin/sh', { mode: 0o755 });
        writeFileSync(`${dir}/text`, '');

        await expect(system.findProgram('tool', `/missing:${dir}`)).resolves.toBe(`${dir}/tool`);
        await expect(system.findProgram(`${dir}/tool`)).resolves.toBe(`${dir}/tool`);
        await expect(system.findProgram('text', dir)).resolves.toBeUndefined();
        await expect(system.findProgram(dir)).resolves.toBeUndefined();
    });

    // A folder in the cloud or on a network can take long to answer, and the window would stand still.
    it('does not wait for the disk', async () => {
        const waiting = Object.keys(fs).filter(name => name.endsWith('Sync'))
            .map(name => [name, () => { throw new Error(`${name} waits for the disk.`); }]);
        fakeNodeModules({ fs: Object.fromEntries(waiting) });
        writeFileSync(`${dir}/tool`, '#!/bin/sh', { mode: 0o755 });
        const path = `${dir}/new/folder/note.html`;

        await system.writeFile(path, 'é');
        expect(await system.exists(path)).toBe(true);
        expect(await system.exists(`${dir}/missing`)).toBe(false);
        expect(await system.isSameFile(path, path)).toBe(true);
        expect(await system.readText(path)).toBe('é');
        expect(await system.readBinary(path)).toEqual(new Uint8Array([0xc3, 0xa9]));
        await system.ensureParentDir(`${dir}/a/b/note.html`);
        expect(await system.exists(`${dir}/a/b`)).toBe(true);
        expect(await system.findProgram('tool', `/missing:${dir}`)).toBe(`${dir}/tool`);
        expect(await system.findProgram('pandoc-which-is-not-there', dir)).toBeUndefined();
        expect(await system.makeTempPath('.html')).toMatch(/\.html$/);
        await system.remove(`${dir}/new`);
        expect(await system.exists(path)).toBe(false);
    });

    it('gives each preview file its own path', async () => {
        const first = await system.makeTempPath('.html');
        const second = await system.makeTempPath('.html');

        expect(first).toMatch(/\.html$/);
        expect(second).not.toBe(first);
    });

    it('runs a process in a folder and environment', async () => {
        const script = 'process.stdout.write([process.cwd(), process.env.PEM_TEST, process.argv[1]].join("|"))';
        const result = await system.runProcess({
            executable: process.execPath,
            args: ['-e', script, 'two words'],
            cwd: dir,
            env: { PEM_TEST: 'value' }
        });

        expect(result).toEqual({ ok: true, stdout: `${dir}|value|two words`, stderr: '' });
    });

    it('keeps characters which arrive in two parts', async () => {
        const script = `
            process.stderr.write(Buffer.from([0xc3]));
            setTimeout(() => process.stderr.write(Buffer.from([0xa9])), 50);
        `;

        expect((await system.runProcess({ executable: process.execPath, args: ['-e', script] })).stderr).toBe('é');
    });

    it('reports a process which fails or cannot be started', async () => {
        const failed = await system.runProcess({
            executable: process.execPath,
            args: ['-e', 'console.error("wrong"); process.exit(3)']
        });
        const missing = await system.runProcess({ executable: `${dir}/missing`, args: [] });

        expect(failed).toEqual({ ok: false, stdout: '', stderr: 'wrong\n' });
        expect(missing).toMatchObject({ ok: false, error: expect.stringContaining('ENOENT') });
    });

    // Node refuses some calls before it starts anything, such as a `.cmd` file on Windows.
    it('reports a process which Node refuses to start', async () => {
        const refused = await system.runProcess({ executable: process.execPath, args: ['-e', '', 'a\0b'] });
        const shell = await system.runShell({ command: 'echo a\0b' });

        expect(refused).toEqual({ ok: false, stdout: '', stderr: '', error: expect.stringContaining('null bytes') });
        expect(shell).toMatchObject({ ok: false, error: expect.stringContaining('null bytes') });
    });

    it('runs a shell command', async () => {
        const result = await system.runShell({ command: 'echo one && echo two', cwd: dir });

        expect(result.ok).toBe(true);
        expect(result.stdout.split(/\s+/)).toEqual(['one', 'two', '']);
    });
});

describe('processes which take too long', () => {
    const system = new DesktopPandocSystem();
    const neverEnds = { executable: process.execPath, args: ['-e', 'setInterval(() => undefined, 1000)'] };

    it('ends a process which is cancelled', async () => {
        const cancellation = new AbortController();
        const run = system.runProcess({ ...neverEnds, signal: cancellation.signal });
        setTimeout(() => cancellation.abort(), 50);

        await expect(run).resolves.toEqual({ ok: false, stdout: '', stderr: '', error: 'Cancelled.' });
    });

    it('does not start a process which was cancelled before', async () => {
        const run = system.runProcess({
            executable: process.execPath,
            args: ['-e', 'console.log("started")'],
            signal: AbortSignal.abort()
        });

        await expect(run).resolves.toEqual({ ok: false, stdout: '', stderr: '', error: 'Cancelled.' });
    });

    it('ends a process after its time limit', async () => {
        await expect(system.runProcess({ ...neverEnds, timeoutMs: 50 }))
            .resolves.toMatchObject({ ok: false, error: 'Stopped after 0.05 seconds.' });
    });

    // The run would only end with the program, as that holds its output open.
    it('also ends the programs which a process has started', async () => {
        const cancellation = new AbortController();
        const started = Date.now();
        const run = system.runShell({ command: 'sleep 4; echo two', signal: cancellation.signal });
        setTimeout(() => cancellation.abort(), 50);

        await expect(run).resolves.toMatchObject({ ok: false, stdout: '' });
        expect(Date.now() - started).toBeLessThan(3000);
    });

    it('reports a shell command which fails without a message', async () => {
        await expect(system.runShell({ command: 'exit 3' })).resolves.toMatchObject({ ok: false });
    });

    describe('and are stopped', () => {
        let dir: string;

        beforeEach(() => {
            dir = realpathSync(mkdtempSync(join(tmpdir(), 'pandoc-stop-')));
        });

        afterEach(() => {
            rmSync(dir, { recursive: true, force: true });
        });

        /** Runs a script of Node, and cancels it once it has written the file `ready`. */
        async function cancelWhenReady(script: string) {
            const cancellation = new AbortController();
            const run = system.runProcess({
                executable: process.execPath, args: ['-e', script], cwd: dir, signal: cancellation.signal
            });
            await waitFor(() => existsSync(`${dir}/ready`));
            cancellation.abort();

            return run;
        }

        // Pandoc removes its temporary files like this, which are in the folder of the note for some PDF engines.
        it('lets a cancelled process clean up', async () => {
            const result = await cancelWhenReady(`
                const fs = require('fs');
                process.on('SIGINT', () => {
                    fs.writeFileSync('cleaned', '');
                    process.exit(0);
                });
                fs.writeFileSync('ready', '');
                setInterval(() => undefined, 1000);
            `);

            expect(result).toEqual({ ok: false, stdout: '', stderr: '', error: 'Cancelled.' });
            expect(existsSync(`${dir}/cleaned`)).toBe(true);
        });

        it('ends a process which does not listen', async () => {
            const result = await cancelWhenReady(`
                process.on('SIGINT', () => undefined);
                process.on('SIGTERM', () => undefined);
                require('fs').writeFileSync('ready', '');
                setInterval(() => undefined, 1000);
            `);

            expect(result).toMatchObject({ ok: false, error: 'Cancelled.' });
        }, 10_000);

        // A shell without a terminal lets its background programs ignore an interrupt.
        it('ends a program which goes on after the process which started it', async () => {
            const cancellation = new AbortController();
            const command = 'sleep 30 > /dev/null 2>&1 & echo $! > pid; wait';
            const run = system.runShell({ command, cwd: dir, signal: cancellation.signal });
            await waitFor(() => existsSync(`${dir}/pid`) && readFileSync(`${dir}/pid`, 'utf8').endsWith('\n'));
            const pid = Number(readFileSync(`${dir}/pid`, 'utf8'));
            expect(isRunning(pid)).toBe(true);

            cancellation.abort();
            await expect(run).resolves.toMatchObject({ ok: false, error: 'Cancelled.' });

            await waitFor(() => !isRunning(pid));
        }, 10_000);
    });
});

function isRunning(pid: number): boolean {
    try {
        return process.kill(pid, 0);
    } catch {
        return false;
    }
}

async function waitFor(condition: () => boolean): Promise<void> {
    while (!condition()) await new Promise(resolve => setTimeout(resolve, 10));
}

describe('platform rules', () => {
    it('gives Pandoc the variables which only one platform needs', () => {
        expect(getPandocPlatformEnvDefaults({ os: 'mac' }).PATH).toContain('/opt/homebrew/bin');
        expect(getPandocPlatformEnvDefaults({ os: 'windows' }))
            .toEqual({ TEXINPUTS: '${pluginDir}/textemplate/;${TEXINPUTS}' });
        expect(getPandocPlatformEnvDefaults({ os: 'linux' })).toEqual({});
        expect(getPandocPlatformEnvDefaults({ os: 'unknown' })).toEqual({});
    });
});
