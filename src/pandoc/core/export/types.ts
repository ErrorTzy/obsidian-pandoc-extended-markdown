export interface PandocProcessOptions {
    cwd?: string;
    /** Added to the environment of the process. */
    env?: Record<string, string>;
    /** Ends the process, and the programs which it has started. The run has failed then. */
    signal?: AbortSignal;
    /** Ends the process like `signal`. Only for calls which are always quick, unlike exports. */
    timeoutMs?: number;
}

export interface PandocRunRequest extends PandocProcessOptions {
    executable: string;
    args: string[];
}

export interface PandocRunResult {
    ok: boolean;
    stdout: string;
    stderr: string;
    /** Why the process could not run or was ended, unlike `stderr`, which it writes itself. */
    error?: string;
}

export type PandocOutputFolderMode = 'last' | 'current' | 'vault' | 'custom';

export interface PandocExportSettings {
    enabled: boolean;
    pandocPath: string;
    defaultOutputFolderMode: PandocOutputFolderMode;
    customOutputFolder: string;
    env: Record<string, string>;
    profiles: ExportProfile[];
    lastExportProfileId?: string;
    lastOutputFolder?: string;
    showOverwriteConfirmation: boolean;
    openOutputFile: boolean;
    revealOutputFile: boolean;
    suggestRuntimeEnvVariables: boolean;
    preview: PandocPreviewSettings;
}

export type OdtPreviewAddonInstallStatus = 'not-installed' | 'installed' | 'failed';

export interface OdtPreviewAddonSettings {
    enabled: boolean;
    status: OdtPreviewAddonInstallStatus;
    version?: string;
    checksum?: string;
    installPath?: string;
    lastError?: string;
}

export interface PandocPreviewSettings {
    debounceMs: number;
    odtAddon: OdtPreviewAddonSettings;
}

export interface ExportVariables extends Record<string, unknown> {
    vaultDir: string;
    pluginDir: string;
    luaFilterDir: string;
    currentPath: string;
    currentDir: string;
    currentFileName: string;
    currentFileFullName: string;
    outputPath: string;
    outputDir: string;
    outputFileName: string;
    outputFileFullName: string;
    outputExtension: string;
    attachmentFolderPath: string;
    embedDirs: string;
    fromFormat: string;
    metadata?: Record<string, unknown>;
}

export interface BaseExportProfile {
    id: string;
    name: string;
    extension: string;
    type: 'pandoc' | 'custom';
    openOutputFile?: boolean;
    revealOutputFile?: boolean;
}

export interface PandocExportProfile extends BaseExportProfile {
    type: 'pandoc';
    inputPath?: string;
    to: string;
    from?: string;
    outputPath?: string;
    standalone?: boolean;
    resourcePaths?: string[];
    luaFilters?: string[];
    metadata?: Record<string, string>;
    extraArgs?: string[];
}

export interface CustomExportProfile extends BaseExportProfile {
    type: 'custom';
    commandTemplate: string;
    shell?: true;
}

export type ExportProfile = PandocExportProfile | CustomExportProfile;

/** The note to export, like `TFile` of Obsidian. */
export interface PandocCurrentFile {
    path: string;
    name: string;
    basename: string;
}

export interface PandocExportRequest {
    currentFile: PandocCurrentFile;
    profile: ExportProfile;
    outputFolder: string;
}

/** Turns the output of a preview into a format which can be shown. */
export interface PandocPreviewConversion {
    inputPath: string;
    outputPath: string;
    to: string;
    extraArgs?: string[];
}

export interface PandocExportResult {
    ok: boolean;
    outputPath?: string;
    error?: string;
}
