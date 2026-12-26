import type {
    ExportProfile,
    PandocExportSettings
} from './types';
import { outputPathTemplate } from '../args/profileArgs';
import { getExportTemplateVariableNames } from '../templates/template';
import { dirname, toAbsolutePath } from '../utils/pathUtils';

export interface ResolveDefaultOutputFolderRequest {
    settings: PandocExportSettings;
    currentFilePath: string;
    vaultDir: string;
    fullCurrentPath?: string;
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
