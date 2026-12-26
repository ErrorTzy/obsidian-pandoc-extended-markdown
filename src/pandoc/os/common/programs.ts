import { basename, joinPath } from '../../core';
import type { PandocPlatformInfo } from '../../core';

export interface ProgramSearch {
    os: PandocPlatformInfo['os'];
    /** The environment of Obsidian. */
    env: Record<string, string>;
    /** Whether there is a file which can be run. */
    isProgram: (path: string) => boolean;
    /** The names of the folders in `path`, or none if it is no folder. */
    listFolders: (path: string) => string[];
}

/**
 * Where installers put Pandoc and LaTeX. `*` stands for the folders of versions and processors, the
 * newest first. Programs which were installed after the start of Obsidian are not in its `PATH`, and
 * on macOS, apps do not get the `PATH` of the shell.
 */
const PROGRAM_FOLDERS: Record<PandocPlatformInfo['os'], string[]> = {
    windows: [
        '${LOCALAPPDATA}/Pandoc', '${ProgramFiles}/Pandoc', '${ProgramFiles(x86)}/Pandoc',
        '${LOCALAPPDATA}/Microsoft/WinGet/Links',
        '${LOCALAPPDATA}/Programs/MiKTeX/miktex/bin/x64', '${ProgramFiles}/MiKTeX/miktex/bin/x64',
        '${SystemDrive}/texlive/*/bin/*', '${APPDATA}/TinyTeX/bin/*', '${ProgramData}/TinyTeX/bin/*',
        '${ProgramData}/chocolatey/bin', '${USERPROFILE}/scoop/shims'
    ],
    mac: [
        '/opt/homebrew/bin', '/usr/local/bin', '/Library/TeX/texbin', '/opt/local/bin', '${HOME}/.local/bin',
        '${HOME}/Library/TinyTeX/bin/*', '/usr/local/texlive/*/bin/*'
    ],
    linux: [
        '/usr/local/bin', '${HOME}/.local/bin', '${HOME}/bin', '/home/linuxbrew/.linuxbrew/bin', '/snap/bin',
        '${HOME}/.nix-profile/bin', '/run/current-system/sw/bin', '${HOME}/.TinyTeX/bin/*', '/usr/local/texlive/*/bin/*',
        '/opt/texlive/*/bin/*'
    ],
    unknown: []
};

/** See `PandocSystemPort.findProgram`. */
export function findProgramFile(name: string, searchPath: string | undefined, search: ProgramSearch): string | undefined {
    const isWindows = search.os === 'windows';
    // Only these can be started without a shell.
    const fileName = isWindows && !/\.[a-z]+$/i.test(name) ? `${name}.exe` : name;
    if (basename(name) !== name) return [name, fileName].find(path => search.isProgram(path));

    const pathFolders = (searchPath ?? search.env.PATH ?? search.env.Path ?? '')
        .split(isWindows ? ';' : ':')
        .map(folder => folder.trim().replace(/^"(.*)"$/, '$1'));
    const usualFolders = PROGRAM_FOLDERS[search.os].flatMap(folder => resolveFolder(folder, search));
    return [...pathFolders, ...usualFolders]
        .filter(Boolean)
        .map(folder => joinPath(folder, fileName))
        .find(path => search.isProgram(path));
}

function resolveFolder(template: string, { env, listFolders }: ProgramSearch): string[] {
    const names = Array.from(template.matchAll(/\$\{([^}]+)\}/g), ([, name]) => name);
    if (names.some(name => !env[name])) return [];
    const folder = template.replace(/\$\{([^}]+)\}/g, (_, name: string) => env[name]);
    const [start, ...parts] = folder.split('/*');

    return parts.reduce<string[]>((folders, part) => folders.flatMap(parent => listFolders(parent)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
        .map(name => `${parent}/${name}${part}`)), [start]);
}
