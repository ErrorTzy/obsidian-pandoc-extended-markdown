import { outputPathTemplate } from '../args/profileArgs';
import { extname } from '../utils/pathUtils';
import { fileTypeOf } from './fileTypes';
import type { FileType } from './fileTypes';
import type { ExportProfile, PandocExportSettings } from './types';

/** Most people want a Word file at first. */
const FIRST_PROFILE_ID = 'docx';
const SLIDES = 'slides';

/** The type of file which a profile writes. */
export function profileFileType(profile: ExportProfile): FileType {
    const { id, type, extension } = profile;
    const to = profile.type === 'pandoc' ? profile.to : '';
    return fileTypeOf({ id, type, to, extension: extname(outputPathTemplate(profile)) || extension });
}

/** The profile of the last export, or the one to start with. */
export function selectExportProfile({ profiles, lastExportProfileId }: PandocExportSettings): ExportProfile | undefined {
    const findProfile = (id?: string) => profiles.find(profile => profile.id === id);

    return findProfile(lastExportProfileId) ?? findProfile(FIRST_PROFILE_ID) ?? profiles[0];
}

export function rememberProfile(settings: PandocExportSettings, profile: ExportProfile): void {
    settings.lastExportProfileId = profile.id;
    settings.lastProfileIds = rememberForType(settings.lastProfileIds, profileFileType(profile), profile.id);
}

/** Adds the profile which was used last for its type of file, and for slides of any kind. */
export function rememberForType(
    remembered: Record<string, string> | undefined,
    { id, tile }: FileType,
    profileId: string
): Record<string, string> {
    return { ...remembered, [id]: profileId, ...(tile === SLIDES ? { [SLIDES]: id } : {}) };
}

/** The id of the kind of slides which was used last, if there is one. */
export function lastSlidesTypeId(remembered: Record<string, string> | undefined): string | undefined {
    return remembered?.[SLIDES];
}
