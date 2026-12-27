import { basename, joinPath } from '../../core';
import type { PandocPlatformInfo } from '../../core';

export interface ProgramSearch {
    os: PandocPlatformInfo['os'];
    /** The environment of Obsidian. */
    env: Record<string, string>;
    /** Whether there is a file which can be run. */
    isProgram: (path: string) => Promise<boolean>;
    /** The names of the folders in `path`, or none if it is no folder. */
    listFolders: (path: string) => Promise<string[]>;
}

/** Conda installs Pandoc for Jupyter, and only a shell gets its folder in `PATH`. */
const CONDA_FOLDERS = ['miniconda3', 'anaconda3', 'miniforge3'];

/**
 * Where installers put Pandoc and LaTeX. `*` stands for the folders of versions and processors, the
 * newest first. Programs which were installed after the start of Obsidian are not in its `PATH`, and
 * on macOS, apps do not get the `PATH` of the shell.
 */
const PROGRAM_FOLDERS: Record<PandocPlatformInfo['os'], string[]> = {
    windows: [
        '${LOCALAPPDATA}/Pandoc', '${ProgramFiles}/Pandoc', '${ProgramFiles(x86)}/Pandoc',
        '${LOCALAPPDATA}/Microsoft/WinGet/Links', '${ProgramFiles}/WinGet/Links',
        '${LOCALAPPDATA}/Programs/MiKTeX/miktex/bin/x64', '${ProgramFiles}/MiKTeX/miktex/bin/x64',
        '${SystemDrive}/texlive/*/bin/*', '${APPDATA}/TinyTeX/bin/*', '${ProgramData}/TinyTeX/bin/*',
        '${ProgramData}/chocolatey/bin', '${USERPROFILE}/scoop/shims', '${ProgramData}/scoop/shims',
        ...CONDA_FOLDERS.map(folder => `\${USERPROFILE}/${folder}/Library/bin`)
    ],
    mac: [
        '/opt/homebrew/bin', '/usr/local/bin', '/Library/TeX/texbin', '/opt/local/bin', '${HOME}/.local/bin',
        '${HOME}/bin', '${HOME}/.cabal/bin', '${HOME}/Library/TinyTeX/bin/*', '/usr/local/texlive/*/bin/*',
        '${HOME}/.nix-profile/bin', '/run/current-system/sw/bin', '/nix/var/nix/profiles/default/bin',
        ...CONDA_FOLDERS.map(folder => `\${HOME}/${folder}/bin`)
    ],
    linux: [
        '/usr/local/bin', '${HOME}/.local/bin', '${HOME}/bin', '${HOME}/.cabal/bin', '/home/linuxbrew/.linuxbrew/bin',
        '/snap/bin', '${HOME}/.nix-profile/bin', '/run/current-system/sw/bin', '/nix/var/nix/profiles/default/bin',
        '${HOME}/.TinyTeX/bin/*', '/usr/local/texlive/*/bin/*', '/opt/texlive/*/bin/*',
        ...CONDA_FOLDERS.map(folder => `\${HOME}/${folder}/bin`)
    ],
    unknown: []
};

/** See `PandocSystemPort.findProgram`. */
export async function findProgramFile(
    name: string,
    searchPath: string | undefined,
    search: ProgramSearch
): Promise<string | undefined> {
    const isWindows = search.os === 'windows';
    // Only these can be started without a shell.
    const fileName = isWindows && !/\.[a-z]+$/i.test(name) ? `${name}.exe` : name;
    if (basename(name) !== name) return findFirstProgram([name, fileName], search);

    const pathFolders = (searchPath ?? search.env.PATH ?? search.env.Path ?? '')
        .split(isWindows ? ';' : ':')
        .map(folder => folder.trim().replace(/^"(.*)"$/, '$1'))
        .filter(Boolean);
    const inPath = await findFirstProgram(pathFolders.map(folder => joinPath(folder, fileName)), search);
    if (inPath) return inPath;

    // The folders are only read if `PATH` does not have the program.
    for (const template of PROGRAM_FOLDERS[search.os]) {
        const folders = await resolveFolder(template, search);
        const found = await findFirstProgram(folders.map(folder => joinPath(folder, fileName)), search);
        if (found) return found;
    }
    return undefined;
}

/** One after the other, as a shell does it, so that the disk is not asked more than needed. */
async function findFirstProgram(paths: string[], { isProgram }: ProgramSearch): Promise<string | undefined> {
    for (const path of paths) {
        if (await isProgram(path)) return path;
    }
    return undefined;
}

async function resolveFolder(template: string, { env, listFolders }: ProgramSearch): Promise<string[]> {
    const names = Array.from(template.matchAll(/\$\{([^}]+)\}/g), ([, name]) => name);
    if (names.some(name => !env[name])) return [];
    const folder = template.replace(/\$\{([^}]+)\}/g, (_, name: string) => env[name]);
    const [start, ...parts] = folder.split('/*');

    let folders = [start];
    for (const part of parts) {
        const found = await Promise.all(folders.map(async parent => (await listFolders(parent))
            .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
            .map(name => `${parent}/${name}${part}`)));
        folders = found.flat();
    }
    return folders;
}
