import {
    existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import { DesktopPandocSystem } from '../../../src/pandoc/os/common/desktopSystem';
import { endedProcessId, fakeNodeModules, restoreNodeModules } from './desktopFixture';

describe('temporary files', () => {
    /** Stands for the temporary folder of the system. */
    let tmp: string;

    beforeEach(() => {
        tmp = realpathSync(mkdtempSync(join(tmpdir(), 'pandoc-temp-')));
        fakeNodeModules({ os: { tmpdir: () => tmp } });
    });

    afterEach(() => {
        restoreNodeModules();
        jest.restoreAllMocks();
        rmSync(tmp, { recursive: true, force: true });
    });

    function leave(folder: string): string {
        mkdirSync(join(tmp, folder));
        writeFileSync(join(tmp, folder, 'pandoc-preview-1.html'), 'a note');
        return join(tmp, folder);
    }

    describe('of previews', () => {
        it('are in a folder which only this user can read, and which nobody can guess', async () => {
            const first = await new DesktopPandocSystem().makeTempPath('.html');
            const second = await new DesktopPandocSystem().makeTempPath('.html');

            expect(dirname(dirname(first))).toBe(tmp);
            expect(statSync(dirname(first)).isDirectory()).toBe(true);
            expect(statSync(dirname(first)).mode & 0o077).toBe(0);
            expect(dirname(second)).not.toBe(dirname(first));
        });

        it('share one folder, also if they are asked for at the same time', async () => {
            const system = new DesktopPandocSystem();
            const paths = await Promise.all(['.html', '.docx', '.html'].map(extension => system.makeTempPath(extension)));

            expect(new Set(paths).size).toBe(3);
            expect(new Set(paths.map(path => dirname(path))).size).toBe(1);
            expect(paths[1]).toMatch(/\.docx$/);
        });

        it('are removed when the plugin ends', async () => {
            const system = new DesktopPandocSystem();
            const path = await system.makeTempPath('.html');
            writeFileSync(path, 'a note');

            system.dispose();

            expect(readdirSync(tmp)).toEqual([]);
            // A dialog which is still open goes on.
            const next = await system.makeTempPath('.html');
            expect(existsSync(dirname(next))).toBe(true);
            expect(dirname(next)).not.toBe(dirname(path));
        });

        it('are removed by what the plugin ends when it unloads', async () => {
            const dependencies = createPandocDependencies();
            const path = await dependencies.system.makeTempPath('.html');
            writeFileSync(path, 'a note');

            dependencies.dispose();

            expect(readdirSync(tmp)).toEqual([]);
        });

        it('need no folder for a system which made none', () => {
            new DesktopPandocSystem().dispose();

            expect(readdirSync(tmp)).toEqual([]);
        });
    });

    describe('which earlier sessions have left', () => {
        it('are removed when the first folder is needed', async () => {
            const crashed = leave(`obsidian-pandoc-${endedProcessId()}-AbCdEf`);
            const running = leave(`obsidian-pandoc-${process.pid}-AbCdEf`);
            const old = leave('obsidian-pandoc-extended-markdown');
            const other = leave('obsidian-pandoc');

            await new DesktopPandocSystem().makeTempPath('.html');

            expect(existsSync(crashed)).toBe(false);
            expect(existsSync(old)).toBe(false);
            expect(existsSync(running)).toBe(true);
            expect(existsSync(other)).toBe(true);
        });

        it('stay if they belong to another user, or are links', async () => {
            const target = leave('target');
            const pid = endedProcessId();
            symlinkSync(target, join(tmp, `obsidian-pandoc-${pid}-link`));
            const others = leave(`obsidian-pandoc-${pid}-AbCdEf`);
            jest.spyOn(process, 'getuid').mockReturnValue(statSync(others).uid + 1);

            await new DesktopPandocSystem().makeTempPath('.html');

            expect(existsSync(others)).toBe(true);
            expect(readdirSync(target)).toEqual(['pandoc-preview-1.html']);
        });
    });
});
