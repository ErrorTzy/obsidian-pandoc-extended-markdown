import type {
    ExportProfile,
    PandocExportRequest,
    PandocExportSettings,
    PandocRunResult
} from './types';
import { outputPathTemplate } from '../args/profileArgs';
import { getExportTemplateVariableNames } from '../templates/template';
import { dirname, joinPath, toAbsolutePath } from '../utils/pathUtils';

export interface ResolveDefaultOutputFolderRequest {
    settings: PandocExportSettings;
    currentFilePath: string;
    vaultDir: string;
    fullCurrentPath?: string;
}

export function selectExportProfile(
    settings: PandocExportSettings
): ExportProfile | undefined {
    return settings.profiles.find(profile => profile.id === settings.lastExportProfileId) ??
        settings.profiles[0];
}

/** The file which the user asks for: the value of `${outputPath}` in templates. */
export function resolveRequestedOutputPath(
    request: PandocExportRequest,
    defaultOutputFolder: string
): string {
    const outputFolder = request.outputFolder ?? defaultOutputFolder;
    const outputFileName = request.outputFileName ||
        `${request.currentFileBaseName}${request.profile.extension}`;

    return joinPath(outputFolder, outputFileName);
}

/** The folder which "last used" offers for the next export. */
export function outputFolderToRemember(
    profile: ExportProfile,
    paths: { requested: string; profile: string; written: string }
): string {
    const writtenFolder = dirname(paths.written);
    const chosenInDialog = writtenFolder !== dirname(paths.profile);
    const addsToRequestedFolder = getExportTemplateVariableNames(outputPathTemplate(profile))
        .some(name => name === 'outputDir' || name === 'outputPath');

    // The template would add its own folders, like `${outputDir}/build`, once more.
    return addsToRequestedFolder && !chosenInDialog ? dirname(paths.requested) : writtenFolder;
}

export function resolveDefaultOutputFolder(request: ResolveDefaultOutputFolderRequest): string {
    const { settings } = request;
    if (settings.defaultOutputFolderMode === 'custom' && settings.customOutputFolder) {
        return toAbsolutePath(settings.customOutputFolder, request.vaultDir);
    }
    if (settings.defaultOutputFolderMode === 'last' && settings.lastOutputFolder) {
        return toAbsolutePath(settings.lastOutputFolder, request.vaultDir);
    }
    if (settings.defaultOutputFolderMode === 'vault') {
        return request.vaultDir;
    }

    return dirname(request.fullCurrentPath ?? request.currentFilePath);
}

export function createCustomShellDisabledResult(commandTemplate: string): PandocRunResult {
    return {
        executable: commandTemplate,
        args: [],
        exitCode: 1,
        signal: null,
        stdout: '',
        stderr: 'Custom shell profile is not explicitly enabled.',
        error: 'Custom shell profile is not explicitly enabled.',
        timedOut: false,
        durationMs: 0,
        ok: false
    };
}
