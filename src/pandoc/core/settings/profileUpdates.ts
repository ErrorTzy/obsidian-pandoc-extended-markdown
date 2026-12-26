import { DEFAULT_EXPORT_PROFILES } from './defaultProfiles';
import { uniqueName } from '../presetNames';
import { createProfileDraft } from '../profileDraft';
import type { AfterExport, ExportProfile } from '../export/types';

/** What the built-in preset for PDF files had before version 2. */
const OLD_PDF_ARGS = ['--pdf-engine=pdflatex'];
/** The built-in presets which came with a version. Older ones may be missing because the user has deleted them. */
/** Before version 4, web pages had it, so that each export downloaded MathJax. */
const OLD_MATH_ARG = '--mathjax=https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg-full.js';
const NEW_PRESETS = [{ version: 3, ids: ['pdf-slides', 'web-slides'] }];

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
    const updated = version < 2 ? profiles.map(updatePdfProfile) : [...profiles];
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

/** Lets the plugin choose the engine, if the user has not changed the preset. */
function updatePdfProfile(profile: ExportProfile): ExportProfile {
    const pdf = DEFAULT_EXPORT_PROFILES.find(({ id }) => id === 'pdf');
    if (profile.id !== 'pdf' || pdf?.type !== 'pandoc') return profile;

    // Saved presets name more defaults than the built-in ones. Their rows in the dialogs are the same.
    return describeProfile(profile) === describeProfile({ ...pdf, extraArgs: OLD_PDF_ARGS }) ? { ...pdf } : profile;
}

function describeProfile(profile: ExportProfile): string {
    return JSON.stringify(createProfileDraft(profile));
}
