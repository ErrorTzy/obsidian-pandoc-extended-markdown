import { describe, expect, it } from '@jest/globals';

import {
    findPandocVersion,
    normalizePandocExecutable,
    parsePandocVersion,
    runPandoc
} from '../../../src/pandoc/core/pandocCall';
import { createRunResult, createSystem, recordRuns } from './guiFixture';

describe('calls of Pandoc', () => {
    it('uses pandoc from PATH when no executable is configured', () => {
        expect(normalizePandocExecutable()).toBe('pandoc');
        expect(normalizePandocExecutable('   ')).toBe('pandoc');
    });

    it('removes wrapping quotes from configured executable paths', () => {
        expect(normalizePandocExecutable('"/usr/local/bin/pandoc"')).toBe('/usr/local/bin/pandoc');
        expect(normalizePandocExecutable("'C:/Program Files/Pandoc/pandoc.exe'")).toBe('C:/Program Files/Pandoc/pandoc.exe');
    });

    it('runs the configured executable with the given folder and environment', async () => {
        const { requests, runProcess } = recordRuns();

        await runPandoc(createSystem({ runProcess }), ['--list-input-formats'], {
            pandocPath: '"/usr/local/bin/pandoc"',
            cwd: '/vault',
            env: { TEXINPUTS: '/tex:' }
        });

        expect(requests).toEqual([{
            executable: '/usr/local/bin/pandoc',
            args: ['--list-input-formats'],
            cwd: '/vault',
            env: { TEXINPUTS: '/tex:' }
        }]);
    });

    it('only limits the time of calls which ask Pandoc something', async () => {
        const { requests, runProcess } = recordRuns();
        const system = createSystem({ runProcess });

        await runPandoc(system, ['note.md'], {});
        await findPandocVersion(system, {});

        expect(requests.map(({ timeoutMs }) => timeoutMs)).toEqual([undefined, expect.any(Number)]);
    });

    it('parses pandoc versions from standard version output', () => {
        expect(parsePandocVersion('pandoc 3.1.12\nFeatures:')).toBe('3.1.12');
        expect(parsePandocVersion('\n\npandoc.exe 3.1.9.1\n')).toBe('3.1.9.1');
        expect(parsePandocVersion('not pandoc')).toBeUndefined();
    });

    it('finds the version of the installed Pandoc', async () => {
        const system = createSystem({ runProcess: async () => createRunResult({ stdout: 'pandoc 3.14\n' }) });
        const without = createSystem({ runProcess: async () => createRunResult({ ok: false, error: 'ENOENT' }) });

        await expect(findPandocVersion(system, {})).resolves.toBe('3.14');
        await expect(findPandocVersion(without, {})).resolves.toBeUndefined();
    });
});
