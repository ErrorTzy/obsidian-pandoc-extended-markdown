import { DEFAULT_EXPORT_PROFILES } from './defaultProfiles';
import { createProfileDraft } from '../profileDraft';
import type { ExportProfile } from '../export/types';

/** What the built-in preset for PDF files had before version 2. */
const OLD_PDF_ARGS = ['--pdf-engine=pdflatex'];

/**
 * Updates a built-in preset which the user has not changed. `version` is the one of the stored
 * presets, so that an engine which the user sets later stays.
 */
export function updateBuiltInProfile(profile: ExportProfile, version: number): ExportProfile {
    const pdf = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'pdf');
    if (version >= 2 || profile.id !== 'pdf' || pdf?.type !== 'pandoc') return profile;

    // Saved presets name more defaults than the built-in ones. Their rows in the dialogs are the same.
    return describeProfile(profile) === describeProfile({ ...pdf, extraArgs: OLD_PDF_ARGS }) ? { ...pdf } : profile;
}

function describeProfile(profile: ExportProfile): string {
    return JSON.stringify(createProfileDraft(profile));
}
