import { joinPath } from '../../core';
import { getProcessId, getUserId, isProcessRunning } from './environment';
import { loadDesktopModule } from './nodeModule';

type FsModule = typeof import('fs');

/** The names of the folders go on with the ID of the process which made them, and random letters. */
const FOLDER_PREFIX = 'obsidian-pandoc-';
const FOLDER_OF_PROCESS = /^obsidian-pandoc-(\d+)-/;
/** Earlier versions kept the previews of all sessions here, and never removed them. */
const OLD_FOLDER = 'obsidian-pandoc-extended-markdown';
/** On Windows, a program which has just been ended still holds its files for a moment. */
const REMOVE_OPTIONS = { recursive: true, force: true, maxRetries: 3, retryDelay: 100 };

/**
 * The temporary folder of one `DesktopPandocSystem`, for its previews. It is new, so that only this user
 * can read it and nobody can guess its name. A fixed one in `/tmp` could be made by another user of the
 * computer.
 */
export class TempFolder {
    private previewFolder?: string;
    private previewFolderRequest?: Promise<string>;
    private previewCount = 0;
    private oldFoldersRemoved?: Promise<void>;

    /** A path for a new file in the folder of the previews, which is made when it is first needed. */
    async makePreviewPath(extension: string): Promise<string> {
        this.previewCount += 1;
        const name = `pandoc-preview-${this.previewCount}${extension}`;
        this.previewFolderRequest ??= this.makeFolder();
        try {
            this.previewFolder = await this.previewFolderRequest;
        } catch (error) {
            this.previewFolderRequest = undefined;
            throw error;
        }

        return joinPath(this.previewFolder, name);
    }

    /** Removes the previews at once. The end of the plugin cannot wait for it. */
    dispose(): void {
        const folder = this.previewFolder;
        this.previewFolder = undefined;
        this.previewFolderRequest = undefined;
        if (!folder) return;

        try {
            loadDesktopModule('fs').rmSync(folder, { recursive: true, force: true });
        } catch {
            // A later session removes it.
        }
    }

    private async makeFolder(): Promise<string> {
        const fs = loadDesktopModule('fs');
        const tempFolder = loadDesktopModule('os').tmpdir();
        this.oldFoldersRemoved ??= removeOldFolders(fs, tempFolder);
        await this.oldFoldersRemoved;

        return fs.promises.mkdtemp(joinPath(tempFolder, `${FOLDER_PREFIX}${getProcessId() ?? 0}-`));
    }
}

/**
 * Removes the folders of processes which do not run any more. They are left after a crash, and when
 * Obsidian quits while a preview is shown.
 */
async function removeOldFolders(fs: FsModule, tempFolder: string): Promise<void> {
    const names = await fs.promises.readdir(tempFolder).catch(() => []);

    await Promise.all(names.filter(isOldFolder).map(async name => {
        const path = joinPath(tempFolder, name);
        if (await isOwnFolder(fs, path)) await fs.promises.rm(path, REMOVE_OPTIONS).catch(() => undefined);
    }));
}

function isOldFolder(name: string): boolean {
    const processId = FOLDER_OF_PROCESS.exec(name)?.[1];

    return name === OLD_FOLDER || (processId !== undefined && !isProcessRunning(Number(processId)));
}

/** Another user can make a folder or a link with such a name, to have the files of this user removed. */
async function isOwnFolder(fs: FsModule, path: string): Promise<boolean> {
    const stats = await fs.promises.lstat(path).catch(() => undefined);
    const userId = getUserId();

    return stats !== undefined && stats.isDirectory() && (userId === undefined || stats.uid === userId);
}
