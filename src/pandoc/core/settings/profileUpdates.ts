import { DEFAULT_EXPORT_PROFILES } from './defaultProfiles';
import { uniqueName } from '../presetNames';
import { createBundledCatalog } from '../catalog/bundledCatalog';
import { createProfileDraft } from '../profileDraft';
import type { AfterExport, ExportProfile } from '../export/types';

/**
 * What built-in presets had before a version. A stored one which still has it was not changed by the
 * user, and becomes the built-in one of now.
 */
const OLD_BUILT_INS = [
    // The plugin chooses the engine for each note.
    { version: 2, id: 'pdf', extraArgs: ['--pdf-engine=pdflatex'] },
    // Pandoc wrote each image of the note again where it was, if the export was next to the note.
    { version: 5, id: 'latex', extraArgs: ['--extract-media=${outputDir}'] }
];
/** Before version 4, web pages had it, so that each export downloaded MathJax. */
const OLD_MATH_ARG = '--mathjax=https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg-full.js';
/**
 * The built-in presets which came with a version. Older ones may be missing because the user has deleted them.
 * A new preset needs an entry here and a higher `PRESETS_VERSION`, or the users of now never get it.
 */
export const NEW_PRESETS = [{ version: 3, ids: ['pdf-slides', 'web-slides'] }];

/** The two switches which were there before one choice took their place. */
export interface OldOutputActions {
    openOutputFile?: boolean;
    revealOutputFile?: boolean;
}

/**
 * Updates the stored presets to those of this version of the plugin. `version` is the one of the
 * stored presets, so that what the user sets or deletes later stays so.
 */
export function updateBuiltInProfiles(profiles: ExportProfile[], version: number): ExportProfile[] {
    const updated = profiles.map(profile => updateOldBuiltIn(profile, version));
    const newIds = NEW_PRESETS.filter(added => added.version > version).flatMap(({ ids }) => ids);
    for (const profile of DEFAULT_EXPORT_PROFILES.filter(({ id }) => newIds.includes(id))) {
        if (updated.some(({ id }) => id === profile.id)) continue;
        updated.push({ ...profile, name: uniqueName(profile.name, updated.map(({ name }) => name)) });
    }
    return version < 4 ? updated.map(removeMathDownload) : updated;
}

/** Turns the two switches into one choice. An opened file also shows where the export is. */
export function migrateOutputActions({ openOutputFile, revealOutputFile }: OldOutputActions): AfterExport | undefined {
    if (openOutputFile === undefined && revealOutputFile === undefined) return undefined;
    if (openOutputFile) return 'open';
    return revealOutputFile ? 'folder' : 'message';
}

/** Does it for a preset, whose switches have won over those for all exports, `general`. */
export function migrateProfileActions(
    profile: ExportProfile & OldOutputActions,
    general: OldOutputActions
): ExportProfile {
    const { openOutputFile, revealOutputFile, ...current } = profile;
    if (openOutputFile === undefined && revealOutputFile === undefined) return current;
    const afterExport = current.afterExport ?? migrateOutputActions({
        openOutputFile: openOutputFile ?? general.openOutputFile,
        revealOutputFile: revealOutputFile ?? general.revealOutputFile
    });
    return { ...current, afterExport };
}

/** The address is the one of the plugin, also in copies of its presets. Others stay. */
function removeMathDownload(profile: ExportProfile): ExportProfile {
    return profile.type === 'pandoc' && profile.extraArgs?.includes(OLD_MATH_ARG) ?
        { ...profile, extraArgs: profile.extraArgs.filter(arg => arg !== OLD_MATH_ARG) } :
        profile;
}

function updateOldBuiltIn(profile: ExportProfile, version: number): ExportProfile {
    const old = OLD_BUILT_INS.find(builtIn => builtIn.id === profile.id && version < builtIn.version);
    const current = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === profile.id);
    if (!old || current?.type !== 'pandoc') return profile;

    // Saved presets name more defaults than the built-in ones. Their rows in the dialogs are the same.
    return describeProfile(profile) === describeProfile({ ...current, extraArgs: old.extraArgs }) ? { ...current } : profile;
}

function describeProfile(profile: ExportProfile): string {
    return JSON.stringify(createProfileDraft(profile, createBundledCatalog()));
}
