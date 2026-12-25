import type { PandocProcessOptions, PandocRunRequest, PandocRunResult } from './export/types';
import type { PandocPreviewArtifact } from './preview/types';
import type { PandocOptionCatalog } from './types';

export interface PandocShellRequest extends PandocProcessOptions {
    command: string;
}

export interface PandocPlatformInfo {
    os: 'linux' | 'mac' | 'windows' | 'unknown';
}

/** Processes, files and platform of the computer. Implemented in `os`. */
export interface PandocSystemPort {
    runProcess(request: PandocRunRequest): Promise<PandocRunResult>;
    runShell(request: PandocShellRequest): Promise<PandocRunResult>;
    exists(path: string): Promise<boolean>;
    /** Creates the folder in which the file `path` is. */
    ensureParentDir(path: string): Promise<void>;
    readText(path: string): Promise<string>;
    readBinary(path: string): Promise<Uint8Array>;
    /** Removes a file, or a folder with everything in it. */
    remove(path: string): Promise<void>;
    /** A path for a file which only a preview needs. */
    makeTempPath(extension: string): Promise<string>;
    platform(): PandocPlatformInfo;
    /** Stands between the folders in a list of paths. */
    pathDelimiter(): string;
}

/** Dialogs and actions of the desktop. Implemented in `os`. */
export interface PandocDesktopPort {
    chooseFile(defaultPath?: string): Promise<string | undefined>;
    chooseFolder(defaultPath?: string): Promise<string | undefined>;
    /** Returns the file to write, which can be another one, or nothing to cancel. */
    confirmOverwrite(path: string): Promise<string | undefined>;
    openOutput(path: string): Promise<void>;
    revealOutput(path: string): Promise<void>;
}

/** Messages to the user during an export. Implemented in `gui`. */
export interface PandocNoticePort {
    /** Shows `message` and a way to cancel until the returned function is called. */
    showProgress(message: string, onCancel: () => void): () => void;
    showError(message: string): void;
    showSuccess(message: string): void;
}

/**
 * Keeps what a version of Pandoc has said about itself, also after Obsidian was closed. It never
 * fails: what cannot be read is not in the cache. Implemented in `gui`.
 */
export interface PandocCatalogCachePort {
    read(pandocVersion: string): Promise<PandocOptionCatalog | undefined>;
    write(pandocVersion: string, catalog: PandocOptionCatalog): Promise<void>;
}

/** Shows a preview. Implemented in `gui`. */
export interface PandocPreviewRendererPort {
    render(artifact: PandocPreviewArtifact): Promise<void>;
}
