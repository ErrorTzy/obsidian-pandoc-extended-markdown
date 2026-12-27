import { describe, expect, it } from '@jest/globals';

import { checkPandocStatus } from '../../../../src/pandoc/core/problems/pandocStatus';
import { createRunResult, createSystem } from '../guiFixture';

describe('status of Pandoc', () => {
    const statusOn = async (os: 'windows' | 'linux', pandocPath: string, found: string) => {
        const system = createSystem({
            platform: () => ({ os }),
            findProgram: async name => [pandocPath, found].includes(name) ? found : undefined,
            runProcess: async () => createRunResult({ stdout: 'pandoc 3.14' })
        });
        return (await checkPandocStatus(system, { pandocPath })).pandoc.text;
    };

    it('does not call the file of the setting another one if Windows adds its ending', async () => {
        await expect(statusOn('windows', 'C:\\Tools\\pandoc', 'C:\\Tools\\pandoc.exe'))
            .resolves.toBe('Version 3.14 (C:\\Tools\\pandoc.exe).');
        await expect(statusOn('windows', 'C:\\Tools\\Pandoc.EXE', 'C:\\Tools\\pandoc.exe'))
            .resolves.toBe('Version 3.14 (C:\\Tools\\pandoc.exe).');
    });

    it('says so if the export uses another file than the setting names', async () => {
        await expect(statusOn('windows', 'C:\\Old\\pandoc.exe', 'C:\\Tools\\pandoc.exe')).resolves
            .toBe('There is no Pandoc at C:\\Old\\pandoc.exe. Instead, the export uses version 3.14 (C:\\Tools\\pandoc.exe).');
        await expect(statusOn('linux', '/opt/pandoc', '/opt/pandoc.exe')).resolves
            .toBe('There is no Pandoc at /opt/pandoc. Instead, the export uses version 3.14 (/opt/pandoc.exe).');
    });
});
