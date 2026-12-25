import type { App, PluginManifest } from 'obsidian';

import {
    basename,
    buildExportVariables,
    joinPath,
    removeExtension,
    resolveDefaultOutputFolder
} from '../../../core';
import type {
    ExportVariableFile,
    ExportVariables,
    ExportVariableVault,
    PandocExportSettings
} from '../../../core';

export interface ExportVariableHost {
    app: App;
    manifest: PluginManifest;
}

export interface ExampleVariablesRequest extends ExportVariableHost {
    settings: PandocExportSettings;
    extension: string;
    pathDelimiter: string;
    windowsPaths: boolean;
}

const EXAMPLE_FILE: ExportVariableFile = {
    path: 'Untitled.md',
    name: 'Untitled.md',
    basename: 'Untitled'
};

/** The variables of an export of `currentFile` which writes `outputPath`. */
export function buildFileVariables(
    host: ExportVariableHost,
    currentFile: ExportVariableFile,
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
    const file: ExportVariableFile = request.app.workspace.getActiveFile() ?? EXAMPLE_FILE;
    const baseName = file.basename ?? removeExtension(basename(file.path));
    const outputPath = joinPath(
        getDefaultOutputFolder(request.app, request.settings, file.path),
        `${baseName}${request.extension}`
    );
    const variables = buildFileVariables(request, file, outputPath, request.pathDelimiter);

    return request.windowsPaths ? withBackslashes(variables) : variables;
}

export function getDefaultOutputFolder(
    app: App,
    settings: PandocExportSettings,
    currentFilePath: string
): string {
    return resolveDefaultOutputFolder({
        settings,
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

function getFullPath(app: App, path: string): string {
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
