import { describe, expect, it } from '@jest/globals';

import { findProgramFile } from '../../../src/pandoc/os/common/programs';
import type { ProgramSearch } from '../../../src/pandoc/os/common/programs';

describe('search for programs', () => {
    it('prefers PATH to the usual folders', () => {
        const files = ['/usr/local/bin/pandoc', '/opt/bin/pandoc'];

        expect(find('pandoc', { os: 'linux', files }, '/bin:/opt/bin')).toBe('/opt/bin/pandoc');
        expect(find('pandoc', { os: 'linux', files }, '/bin')).toBe('/usr/local/bin/pandoc');
        expect(find('pandoc', { os: 'linux', files: [] }, '/bin')).toBeUndefined();
    });

    it.each([
        ['mac', { HOME: '/Users/me' }, '/opt/homebrew/bin/pandoc'],
        ['mac', { HOME: '/Users/me' }, '/Library/TeX/texbin/xelatex'],
        ['mac', { HOME: '/Users/me' }, '/Users/me/Library/TinyTeX/bin/universal-darwin/xelatex'],
        ['linux', { HOME: '/home/me' }, '/home/me/.TinyTeX/bin/x86_64-linux/xelatex'],
        ['windows', { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, 'C:\\Users\\me\\AppData\\Local/Pandoc/pandoc.exe'],
        ['windows', { ProgramFiles: 'C:\\Program Files' }, 'C:\\Program Files/MiKTeX/miktex/bin/x64/xelatex.exe'],
        ['windows', { SystemDrive: 'C:' }, 'C:/texlive/2026/bin/windows/xelatex.exe']
    ] as const)('looks where installers put them: %s %j %s', (os, env, file) => {
        const name = file.split('/').pop()!.replace('.exe', '');

        expect(find(name, { os, env, files: [file] }, '')).toBe(file);
    });

    it('takes the newest version', () => {
        const files = ['2024', '2026', '2025'].map(year => `/usr/local/texlive/${year}/bin/x86_64-linux/xelatex`);

        expect(find('xelatex', { os: 'linux', files }, '')).toBe(files[1]);
    });

    it('knows the files of Windows', () => {
        const files = ['C:\\Tools/pandoc.exe'];

        expect(find('pandoc', { os: 'windows', files, env: { Path: '"C:\\Tools";D:\\x' } })).toBe(files[0]);
        expect(find('C:\\Tools/pandoc', { os: 'windows', files })).toBe(files[0]);
        expect(find('C:\\Other\\pandoc.exe', { os: 'windows', files })).toBeUndefined();
    });
});

interface FakeFiles {
    os: ProgramSearch['os'];
    files: readonly string[];
    env?: Record<string, string>;
}

function find(name: string, { os, files, env = {} }: FakeFiles, searchPath?: string): string | undefined {
    return findProgramFile(name, searchPath, {
        os,
        env,
        isProgram: path => files.includes(path),
        listFolders: path => files.filter(file => file.startsWith(`${path}/`)).map(file => file.slice(path.length + 1).split('/')[0])
    });
}
