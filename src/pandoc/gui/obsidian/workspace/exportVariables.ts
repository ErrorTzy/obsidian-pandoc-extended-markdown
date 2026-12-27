import type { App, PluginManifest } from 'obsidian';

import {
    buildExportVariables,
    buildTemplateVariableContext,
    joinPath,
    planOutput,
    resolveDefaultOutputFolder
} from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';
import type {
    ExportProfile,
    ExportVariables,
    ExportVariableVault,
    PandocCurrentFile,
    PandocExportSettings,
    PandocSystemPort,
    TemplateVariableContext
} from '../../../core';

export interface ExportVariableHost {
    app: App;
    manifest: PluginManifest;
}

export interface ExampleVariablesRequest extends ExportVariableHost {
    settings: PandocExportSettings;
    profile: ExportProfile;
    system: Pick<PandocSystemPort, 'pathDelimiter' | 'platform'>;
}

/** Stands for a note where there is none. */
export const EXAMPLE_FILE: PandocCurrentFile = {
    path: 'Untitled.md',
    name: 'Untitled.md',
    basename: 'Untitled'
};

/** The variables of an export of `currentFile` which writes `outputPath`. */
export function buildFileVariables(
    host: ExportVariableHost,
    currentFile: PandocCurrentFile,
    outputPath: string,
    pathDelimiter: string
): ExportVariables {
    return buildExportVariables({
        vault: exportVault(host.app),
        metadataCache: host.app.metadataCache,
        currentFile,
        outputPath,
        pluginDir: getPluginDir(host),
        pathDelimiter
    });
}

/** What the fields of the dialogs suggest, and show instead of variables. */
export function createTemplateContext(
    plugin: PandocExportPlugin,
    { runtimeEnv, system }: Pick<ObsidianPandocGuiDependencies, 'runtimeEnv' | 'system'>,
    currentFile: PandocCurrentFile,
    outputPath: string
): TemplateVariableContext {
    return buildTemplateVariableContext(
        buildFileVariables(plugin, currentFile, outputPath, system.pathDelimiter()),
        plugin.settings.pandocExport.suggestRuntimeEnvVariables ? runtimeEnv : {}
    );
}

/** The variables which do not depend on a file. */
export function getPluginVariables(
    host: ExportVariableHost
): Pick<ExportVariables, 'vaultDir' | 'pluginDir' | 'luaFilterDir'> {
    const pluginDir = getPluginDir(host);
    return {
        vaultDir: getVaultDir(host.app),
        pluginDir,
        luaFilterDir: joinPath(pluginDir, 'lua_filter')
    };
}

/** Example values for editors which are not about one export: of the active file, if there is one. */
export function buildExampleVariables(request: ExampleVariablesRequest): ExportVariables {
    const { app, profile, settings, system } = request;
    const currentFile: PandocCurrentFile = app.workspace.getActiveFile() ?? EXAMPLE_FILE;
    const { variables } = planOutput(
        { currentFile, profile, outputFolder: getDefaultOutputFolder(app, settings, currentFile.path) },
        outputPath => ({
            variables: buildFileVariables(request, currentFile, outputPath, system.pathDelimiter())
        }),
        system.platform()
    ).context;

    return system.platform().os === 'windows' ? withBackslashes(variables) : variables;
}

/** `runtimeEnv` is the environment of the system, for a folder of the settings which begins with `~`. */
export function getDefaultOutputFolder(
    app: App,
    settings: PandocExportSettings,
    currentFilePath: string,
    runtimeEnv?: Record<string, string>
): string {
    return resolveDefaultOutputFolder({
        settings,
        runtimeEnv,
        currentFilePath,
        vaultDir: getVaultDir(app),
        fullCurrentPath: getFullPath(app, currentFilePath)
    });
}

export function getVaultDir(app: App): string {
    return exportVault(app).adapter?.getBasePath?.() ?? '';
}

function getPluginDir(host: ExportVariableHost): string {
    return joinPath(
        getVaultDir(host.app),
        host.manifest.dir ?? joinPath(host.app.vault.configDir, 'plugins', host.manifest.id)
    );
}

export function getFullPath(app: App, path: string): string {
    return exportVault(app).adapter?.getFullPath?.(path) ?? joinPath(getVaultDir(app), path);
}

/** The desktop adapter and `vault.config` are missing in the types of Obsidian. */
function exportVault(app: App): ExportVariableVault {
    return app.vault as ExportVariableVault;
}

function withBackslashes(variables: ExportVariables): ExportVariables {
    const convert = (path: string) => path.replace(/\//g, '\\');

    return {
        ...variables,
        vaultDir: convert(variables.vaultDir),
        pluginDir: convert(variables.pluginDir),
        luaFilterDir: convert(variables.luaFilterDir),
        currentPath: convert(variables.currentPath),
        currentDir: convert(variables.currentDir),
        outputPath: convert(variables.outputPath),
        outputDir: convert(variables.outputDir),
        attachmentFolderPath: convert(variables.attachmentFolderPath),
        embedDirs: convert(variables.embedDirs)
    };
}
