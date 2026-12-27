import type { CitationSettings } from '../citations/citationPlan';
import type { RememberedFonts } from '../pdf/pdfFonts';
import type { PandocProblem, PandocProblemAction } from '../problems/types';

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
    /** Whether there is no such program. */
    isMissing?: boolean;
}

/** What happens after an export: only a message, or the file is also opened, or shown in its folder. */
export type AfterExport = 'message' | 'open' | 'folder';

export type PandocOutputFolderMode = 'last' | 'current' | 'vault' | 'custom';

export interface PandocExportSettings {
    enabled: boolean;
    pandocPath: string;
    defaultOutputFolderMode: PandocOutputFolderMode;
    customOutputFolder: string;
    env: Record<string, string>;
    profiles: ExportProfile[];
    /** What is stored as a preset but is none, such as one with a mistake which was written by hand. */
    unreadProfiles?: unknown[];
    lastExportProfileId?: string;
    /**
     * The profile of the last export for each type of file, by the id of the type. Under `slides`: the id
     * of the type of slides which was used last.
     */
    lastProfileIds: Record<string, string>;
    lastOutputFolder?: string;
    showOverwriteConfirmation: boolean;
    afterExport: AfterExport;
    suggestRuntimeEnvVariables: boolean;
    /** The fonts which the user has chosen for PDF files. */
    pdfFonts: RememberedFonts;
    citations: CitationSettings;
    /** Rises when built-in presets change, so that stored ones are only updated once. */
    presetsVersion: number;
    preview: PandocPreviewSettings;
}

export interface PandocPreviewSettings {
    debounceMs: number;
    /**
     * Versions up to 1.8 could download WebODF for the preview of ODT files. Set if stored settings
     * say so, until its files are removed.
     */
    removeOdtAddonFiles?: true;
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
    /** Wins over the setting for all exports. */
    afterExport?: AfterExport;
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
    /** Whether citations stay as they are written. Else they are formatted if their sources are known. */
    keepsCitations?: true;
    /** Whether only the filters in `luaFilters` are used. Else those for the syntax of the plugin are added. */
    withoutPluginSyntax?: true;
    /** What the plugin would add for a note, but the user has removed, such as `--mathml`. */
    withoutArgs?: string[];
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
    /** The name which the user has typed for the file, without an extension. No other one is tried then. */
    outputName?: string;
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
    /** Explains `error`, or what the file lacks if the export has succeeded. */
    problem?: PandocProblem;
    /** Does what the user has chosen, and returns another try, or nothing if there cannot be one. */
    solve?: (action: PandocProblemAction) => Promise<PandocExportRun | undefined>;
}

export type PandocExportRun = (signal: AbortSignal) => Promise<PandocExportResult>;
