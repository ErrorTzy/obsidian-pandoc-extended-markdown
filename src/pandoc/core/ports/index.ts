import type {
    PandocExportResult,
    PandocExportSettings,
    PandocRunRequest,
    PandocRunResult
} from '../export/types';
import type { PandocPreviewResult } from '../preview/previewWorkflow';
import type { PandocPreviewArtifact } from '../preview/types';
import type {
    PandocOptionCatalog,
    ProfileDraft,
    ProfileOptionRow
} from '../types';

export type PandocProcessRequest = PandocRunRequest;

export interface PandocShellRequest {
    command: string;
    cwd?: string;
    env?: Record<string, string>;
    timeoutMs?: number;
}

export interface PandocPlatformInfo {
    os: 'linux' | 'mac' | 'windows' | 'unknown';
    arch?: string;
    isDesktop: boolean;
}

export interface PandocSystemPort {
    runProcess(request: PandocProcessRequest): Promise<PandocRunResult>;
    runShell?(request: PandocShellRequest): Promise<PandocRunResult>;
    exists(path: string): Promise<boolean>;
    ensureDir(path: string): Promise<void>;
    readText(path: string): Promise<string>;
    readBinary(path: string): Promise<Uint8Array>;
    writeFile(path: string, data: Uint8Array | string): Promise<void>;
    removeFile(path: string): Promise<void>;
    makeTempPath(extension: string): Promise<string>;
    platform(): PandocPlatformInfo;
    pathDelimiter(): string;
    hash?(data: Uint8Array | string): Promise<string>;
    download?(url: string): Promise<Uint8Array>;
}

export interface PandocCurrentFile {
    path: string;
    name: string;
    basename: string;
}

export interface PandocEmbed {
    sourcePath: string;
    targetPath: string;
}

export interface PandocWorkspacePort {
    vaultPath(): Promise<string>;
    pluginPath(): Promise<string>;
    currentFile(): Promise<PandocCurrentFile | undefined>;
    readFrontmatter(filePath: string): Promise<Record<string, unknown>>;
    resolveEmbeds(filePath: string): Promise<PandocEmbed[]>;
    attachmentFolder(filePath: string): Promise<string>;
    loadSettings(): Promise<PandocExportSettings>;
    saveSettings(settings: PandocExportSettings): Promise<void>;
}

export interface PandocChooseFileRequest {
    defaultPath?: string;
    extensions?: string[];
}

export interface PandocChooseFolderRequest {
    defaultPath?: string;
}

export interface PandocProgressHandle {
    update(message: string): void;
    close(): void;
}

export interface PandocUserInteractionPort {
    chooseFile(request: PandocChooseFileRequest): Promise<string | undefined>;
    chooseFolder(request: PandocChooseFolderRequest): Promise<string | undefined>;
    confirmOverwrite(path: string): Promise<string | undefined>;
    showProgress(message: string): PandocProgressHandle;
    showError(message: string): void;
    showSuccess(message: string): void;
    openOutput(path: string): Promise<void>;
    revealOutput(path: string): Promise<void>;
}

export interface PandocOutputTarget {
    folder?: string;
    fileName?: string;
    overwrite?: boolean;
}

export type PandocProfileDraft = ProfileDraft;
export type PandocOptionRowPatch = Partial<Omit<ProfileOptionRow, 'id'>>;

export interface PandocPreviewRendererPort {
    render(artifact: PandocPreviewArtifact): Promise<void>;
}

export interface PandocExportController {
    loadCatalog(): Promise<PandocOptionCatalog>;
    selectProfile(profileId: string): Promise<PandocProfileDraft>;
    editOptionRow(rowId: string, patch: PandocOptionRowPatch): Promise<PandocProfileDraft>;
    setOutputTarget(target: PandocOutputTarget): Promise<void>;
    refreshPreview(): Promise<PandocPreviewResult>;
    export(): Promise<PandocExportResult>;
    cancel(): Promise<void>;
}
