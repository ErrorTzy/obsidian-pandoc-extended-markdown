import { describe, expect, it } from '@jest/globals';

import { findProgramFile } from '../../../src/pandoc/os/common/programs';
import type { ProgramSearch } from '../../../src/pandoc/os/common/programs';

describe('search for programs', () => {
    it('prefers PATH to the usual folders', async () => {
        const files = ['/usr/local/bin/pandoc', '/opt/bin/pandoc'];

        expect(await find('pandoc', { os: 'linux', files }, '/bin:/opt/bin')).toBe('/opt/bin/pandoc');
        expect(await find('pandoc', { os: 'linux', files }, '/bin')).toBe('/usr/local/bin/pandoc');
        expect(await find('pandoc', { os: 'linux', files: [] }, '/bin')).toBeUndefined();
    });

    it.each([
        ['mac', { HOME: '/Users/me' }, '/opt/homebrew/bin/pandoc'],
        ['mac', { HOME: '/Users/me' }, '/Library/TeX/texbin/xelatex'],
        ['mac', { HOME: '/Users/me' }, '/Users/me/Library/TinyTeX/bin/universal-darwin/xelatex'],
        ['linux', { HOME: '/home/me' }, '/home/me/.TinyTeX/bin/x86_64-linux/xelatex'],
        ['windows', { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, 'C:\\Users\\me\\AppData\\Local/Pandoc/pandoc.exe'],
        ['windows', { ProgramFiles: 'C:\\Program Files' }, 'C:\\Program Files/MiKTeX/miktex/bin/x64/xelatex.exe'],
        ['windows', { SystemDrive: 'C:' }, 'C:/texlive/2026/bin/windows/xelatex.exe'],
        // Conda installs Pandoc for Jupyter, and only a shell has its folder in `PATH`.
        ['mac', { HOME: '/Users/me' }, '/Users/me/miniconda3/bin/pandoc'],
        ['linux', { HOME: '/home/me' }, '/home/me/anaconda3/bin/pandoc'],
        ['linux', { HOME: '/home/me' }, '/home/me/miniforge3/bin/pandoc'],
        ['windows', { USERPROFILE: 'C:\\Users\\me' }, 'C:\\Users\\me/miniconda3/Library/bin/pandoc.exe'],
        ['windows', { USERPROFILE: 'C:\\Users\\me' }, 'C:\\Users\\me/anaconda3/Library/bin/pandoc.exe'],
        ['mac', { HOME: '/Users/me' }, '/Users/me/.nix-profile/bin/pandoc'],
        ['mac', {}, '/run/current-system/sw/bin/pandoc'],
        ['mac', {}, '/nix/var/nix/profiles/default/bin/pandoc'],
        ['linux', {}, '/nix/var/nix/profiles/default/bin/pandoc'],
        ['mac', { HOME: '/Users/me' }, '/Users/me/.cabal/bin/pandoc'],
        ['linux', { HOME: '/home/me' }, '/home/me/.cabal/bin/pandoc'],
        ['mac', { HOME: '/Users/me' }, '/Users/me/bin/pandoc'],
        ['windows', { ProgramData: 'C:\\ProgramData' }, 'C:\\ProgramData/scoop/shims/pandoc.exe'],
        ['windows', { ProgramFiles: 'C:\\Program Files' }, 'C:\\Program Files/WinGet/Links/pandoc.exe']
    ] as const)('looks where installers put them: %s %j %s', async (os, env, file) => {
        const name = file.split('/').pop()!.replace('.exe', '');

        expect(await find(name, { os, env, files: [file] }, '')).toBe(file);
    });

    it('takes the newest version', async () => {
        const files = ['2024', '2026', '2025'].map(year => `/usr/local/texlive/${year}/bin/x86_64-linux/xelatex`);

        expect(await find('xelatex', { os: 'linux', files }, '')).toBe(files[1]);
    });

    it('knows the files of Windows', async () => {
        const files = ['C:\\Tools/pandoc.exe'];

        expect(await find('pandoc', { os: 'windows', files, env: { Path: '"C:\\Tools";D:\\x' } })).toBe(files[0]);
        expect(await find('C:\\Tools/pandoc', { os: 'windows', files })).toBe(files[0]);
        expect(await find('C:\\Other\\pandoc.exe', { os: 'windows', files })).toBeUndefined();
    });
});

interface FakeFiles {
    os: ProgramSearch['os'];
    files: readonly string[];
    env?: Record<string, string>;
}

function find(name: string, { os, files, env = {} }: FakeFiles, searchPath?: string): Promise<string | undefined> {
    return findProgramFile(name, searchPath, {
        os,
        env,
        isProgram: async path => files.includes(path),
        listFolders: async path => files.filter(file => file.startsWith(`${path}/`)).map(file => file.slice(path.length + 1).split('/')[0])
    });
}
