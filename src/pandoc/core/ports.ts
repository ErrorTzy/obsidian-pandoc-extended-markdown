import type { PandocProcessOptions, PandocRunRequest, PandocRunResult } from './export/types';
import type { PandocPreviewArtifact } from './preview/types';
import type { FontFace } from './pdf/fontFaces';
import type { PandocProblem, PandocProblemAction } from './problems/types';
import type { PandocOptionCatalog } from './types';

export interface PandocShellRequest extends PandocProcessOptions {
    command: string;
}

export interface PandocPlatformInfo {
    os: 'linux' | 'mac' | 'windows' | 'unknown';
}

export interface PandocFileStat {
    /** In bytes. */
    size: number;
    /** When the file last changed, in milliseconds. */
    modified: number;
}

/** Processes, files and platform of the computer. Implemented in `os`. */
export interface PandocSystemPort {
    runProcess(request: PandocRunRequest): Promise<PandocRunResult>;
    runShell(request: PandocShellRequest): Promise<PandocRunResult>;
    exists(path: string): Promise<boolean>;
    /** Tells whether a file has changed without reading it. Nothing if there is no file, or if this is not known. */
    statFile(path: string): Promise<PandocFileStat | undefined>;
    /** Whether both paths lead to one existing file, also through links or with other upper and lower case. */
    isSameFile(a: string, b: string): Promise<boolean>;
    /**
     * The file of a program: `name` itself if it is a path, else from the folders in `searchPath`, a
     * value like `PATH`, or from those in which such programs are usually installed.
     */
    findProgram(name: string, searchPath?: string): Promise<string | undefined>;
    /** Creates the folder in which the file `path` is. */
    ensureParentDir(path: string): Promise<void>;
    readText(path: string): Promise<string>;
    readBinary(path: string): Promise<Uint8Array>;
    /** Also creates the folder of the file. */
    writeFile(path: string, data: Uint8Array | string): Promise<void>;
    /** Gives a file another path, in place of a file which is there. */
    renameFile(from: string, to: string): Promise<void>;
    /** Removes a file, or a folder with everything in it. */
    remove(path: string): Promise<void>;
    /** A path for a file which only a preview needs. */
    makeTempPath(extension: string): Promise<string>;
    platform(): PandocPlatformInfo;
    /** Stands between the folders in a list of paths. */
    pathDelimiter(): string;
}

/** Files which a dialog offers, such as those with the extension `csl`. */
export interface PandocFileKind {
    name: string;
    extensions: string[];
}

/** Dialogs and actions of the desktop. Implemented in `os`. */
export interface PandocDesktopPort {
    chooseFile(defaultPath?: string, kind?: PandocFileKind): Promise<string | undefined>;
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
    /** Stays until the user closes it or chooses what to do. */
    showProblem(problem: PandocProblem, onAction: (action: PandocProblemAction) => void): void;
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

/** Lists the fonts of the computer, or none if this version of Obsidian cannot. Implemented in `gui`. */
export interface PandocFontPort {
    listFonts(): Promise<FontFace[]>;
}

/** Shows a preview. Implemented in `gui`. */
export interface PandocPreviewRendererPort {
    render(artifact: PandocPreviewArtifact): Promise<void>;
}
