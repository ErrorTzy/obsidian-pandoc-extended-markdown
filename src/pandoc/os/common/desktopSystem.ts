import { dirname } from '../../core';
import { getPlatformInfo, getProcessEnv } from './environment';
import { loadDesktopModule } from './nodeModule';
import { runProcess, runShellCommand } from './processes';
import { findProgramFile } from './programs';
import { TempFolder } from './tempFolder';
import type {
    PandocFileStat,
    PandocPlatformInfo,
    PandocRunRequest,
    PandocRunResult,
    PandocShellRequest,
    PandocSystemPort
} from '../../core';

export class DesktopPandocSystem implements PandocSystemPort {
    private readonly tempFolder = new TempFolder();

    runProcess(request: PandocRunRequest): Promise<PandocRunResult> {
        return runProcess(request);
    }

    runShell(request: PandocShellRequest): Promise<PandocRunResult> {
        return runShellCommand(request);
    }

    async exists(path: string): Promise<boolean> {
        return files().access(path).then(() => true, () => false);
    }

    async statFile(path: string): Promise<PandocFileStat | undefined> {
        const stat = await files().stat(path).catch(() => undefined);
        return stat && { size: stat.size, modified: stat.mtimeMs };
    }

    async isSameFile(a: string, b: string): Promise<boolean> {
        // A path which cannot be looked up, such as one which is too long, is not known to be the same file.
        const [first, second] = await Promise.all([a, b].map(path =>
            files().stat(path, { bigint: true }).catch(() => undefined)));
        // Some network drives have no numbers for files.
        return Boolean(first?.ino && first.ino === second?.ino && first.dev === second.dev);
    }

    findProgram(name: string, searchPath?: string): Promise<string | undefined> {
        return findProgramFile(name, searchPath, {
            os: this.platform().os,
            env: getProcessEnv(),
            isProgram,
            listFolders
        });
    }

    async ensureParentDir(path: string): Promise<void> {
        const dir = dirname(path);
        if (dir) await files().mkdir(dir, { recursive: true });
    }

    readText(path: string): Promise<string> {
        return files().readFile(path, 'utf8');
    }

    async readBinary(path: string): Promise<Uint8Array> {
        return new Uint8Array(await files().readFile(path));
    }

    async writeFile(path: string, data: Uint8Array | string): Promise<void> {
        await this.ensureParentDir(path);
        await files().writeFile(path, data);
    }

    renameFile(from: string, to: string): Promise<void> {
        return files().rename(from, to);
    }

    remove(path: string): Promise<void> {
        return files().rm(path, { recursive: true, force: true });
    }

    makeTempPath(extension: string): Promise<string> {
        return this.tempFolder.makePreviewPath(extension);
    }

    /** Removes the files of the previews. For the end of the plugin. */
    dispose(): void {
        this.tempFolder.dispose();
    }

    platform(): PandocPlatformInfo {
        return getPlatformInfo();
    }

    pathDelimiter(): string {
        return this.platform().os === 'windows' ? ';' : ':';
    }
}

async function isProgram(path: string): Promise<boolean> {
    try {
        await files().access(path, loadDesktopModule('fs').constants.X_OK);
        return (await files().stat(path)).isFile();
    } catch {
        return false;
    }
}

function listFolders(path: string): Promise<string[]> {
    return files().readdir(path).catch(() => []);
}

/**
 * The file functions of Node which do not make the window wait for the disk. A folder in the cloud or on
 * a network can take long to answer.
 */
function files(): typeof import('fs').promises {
    return loadDesktopModule('fs').promises;
}
