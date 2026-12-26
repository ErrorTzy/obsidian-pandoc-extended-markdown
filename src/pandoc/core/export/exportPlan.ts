import type {
    ExportProfile,
    PandocExportSettings
} from './types';
import { outputPathTemplate } from '../args/profileArgs';
import { getExportTemplateVariableNames } from '../templates/template';
import { dirname, toAbsolutePath } from '../utils/pathUtils';

/** Most people want a Word file at first. */
const FIRST_PROFILE_ID = 'docx';

export interface ResolveDefaultOutputFolderRequest {
    settings: PandocExportSettings;
    currentFilePath: string;
    vaultDir: string;
    fullCurrentPath?: string;
}

/** The profile of the last export, or the one to start with. */
export function selectExportProfile(
    settings: PandocExportSettings
): ExportProfile | undefined {
    const findProfile = (id?: string) => settings.profiles.find(profile => profile.id === id);

    return findProfile(settings.lastExportProfileId) ?? findProfile(FIRST_PROFILE_ID) ?? settings.profiles[0];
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
