import {
    cloneDefaultProfiles,
    DEFAULT_PANDOC_EXPORT_SETTINGS
} from './defaultProfiles';
import { isUsableFontName } from '../pdf/fontNames';
import { isFontScript } from '../pdf/scripts';
import { uniqueId } from '../presetNames';
import { findProfileProblem, isProfile, isRecord } from './storedProfiles';
import { migrateOutputActions, migrateProfileActions, updateBuiltInProfiles } from './profileUpdates';
import type { CitationSettings } from '../citations/citationPlan';
import type { RememberedFonts } from '../pdf/pdfFonts';
import type { OldOutputActions } from './profileUpdates';
import {
    AfterExport,
    ExportProfile,
    PandocExportSettings,
    PandocOutputFolderMode,
    PandocPreviewSettings
} from '../export/types';

const OUTPUT_FOLDER_MODES = new Set<PandocOutputFolderMode>([
    'last',
    'current',
    'vault',
    'custom'
]);

/** What `data.json` can have. Nothing in it is checked yet. */
type StoredSettings = Partial<PandocExportSettings> & OldOutputActions & Record<string, unknown>;

/** The preview settings of versions up to 1.8, which could download WebODF to show ODT files. */
interface OldPreviewSettings {
    odtAddon?: { status?: unknown; installPath?: unknown };
}

/** The keys which older versions wrote, and which are read only once. */
const OLD_KEYS = ['openOutputFile', 'revealOutputFile'];

/**
 * Completes the stored settings. What this version does not know stays, as a newer one can have
 * written it, and a save would else delete it.
 */
export function normalizePandocExportSettings(settings?: Partial<PandocExportSettings>): PandocExportSettings {
    const source: StoredSettings = isRecord(settings) ? settings : {};
    const defaults = DEFAULT_PANDOC_EXPORT_SETTINGS;
    const storedVersion = readVersion(source.presetsVersion);
    const { profiles, unread } = readProfiles(source, storedVersion);

    return {
        ...withoutKeys(source, [...OLD_KEYS, 'unreadProfiles']),
        enabled: readBoolean(source.enabled, defaults.enabled),
        pandocPath: readText(source.pandocPath) ?? defaults.pandocPath,
        defaultOutputFolderMode: normalizeFolderMode(source.defaultOutputFolderMode),
        customOutputFolder: readText(source.customOutputFolder) ?? '',
        env: readTexts(source.env),
        profiles,
        // Kept in the file, so that a mistake in a preset which was written by hand does not delete it.
        ...(unread.length > 0 ? { unreadProfiles: unread } : {}),
        lastExportProfileId: readText(source.lastExportProfileId),
        lastProfileIds: readTexts(source.lastProfileIds),
        lastOutputFolder: readText(source.lastOutputFolder),
        showOverwriteConfirmation: readBoolean(source.showOverwriteConfirmation, defaults.showOverwriteConfirmation),
        afterExport: isAfterExport(source.afterExport) ?
            source.afterExport :
            migrateOutputActions(source) ?? defaults.afterExport,
        suggestRuntimeEnvVariables: readBoolean(source.suggestRuntimeEnvVariables, defaults.suggestRuntimeEnvVariables),
        pdfFonts: normalizePdfFonts(source.pdfFonts),
        citations: normalizeCitationSettings(source.citations),
        // A newer version does not add its presets again then, which the user may have deleted.
        presetsVersion: Math.max(storedVersion, defaults.presetsVersion),
        preview: normalizePreviewSettings(isRecord(source.preview) ? source.preview : undefined)
    };
}

/** Says for each preset which could not be read what is wrong with it. */
export function describeUnreadProfiles({ unreadProfiles = [] }: PandocExportSettings): string[] {
    return unreadProfiles.flatMap(profile => findProfileProblem(profile) ?? []);
}

function normalizeFolderMode(mode?: PandocOutputFolderMode): PandocOutputFolderMode {
    if (mode && OUTPUT_FOLDER_MODES.has(mode)) {
        return mode;
    }

    return DEFAULT_PANDOC_EXPORT_SETTINGS.defaultOutputFolderMode;
}

/** Also tries those again which could not be read, as the user may have corrected them. */
function readProfiles(source: StoredSettings, version: number): { profiles: ExportProfile[]; unread: unknown[] } {
    const stored = [source.profiles, source.unreadProfiles].flatMap((list): unknown[] => Array.isArray(list) ? list : []);
    const profiles: ExportProfile[] = [];
    const unread: unknown[] = [];
    for (const profile of stored) {
        if (!isProfile(profile)) {
            unread.push(profile);
            continue;
        }
        // A copy which still has the id of its original.
        const ids = profiles.map(({ id }) => id);
        const id = ids.includes(profile.id) ? uniqueId(profile.name, ids) : profile.id;
        profiles.push(migrateProfileActions({ ...profile, id }, source));
    }

    return { profiles: profiles.length > 0 ? updateBuiltInProfiles(profiles, version) : cloneDefaultProfiles(), unread };
}

/** Presets without a version are from before there was one. */
function readVersion(version: unknown): number {
    return typeof version === 'number' && Number.isFinite(version) ? version : 1;
}

function readText(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
}

function readBoolean(value: unknown, standard: boolean): boolean {
    return typeof value === 'boolean' ? value : standard;
}

/** The texts of an object by their names, such as the variables of the environment. */
function readTexts(value: unknown): Record<string, string> {
    if (!isRecord(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

function withoutKeys(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
    return Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)));
}

function isAfterExport(value: unknown): value is AfterExport {
    return value === 'message' || value === 'open' || value === 'folder';
}

/** Drops what is no name of a font, as it goes into the source for LaTeX. */
function normalizePdfFonts(fonts: unknown): RememberedFonts {
    if (typeof fonts !== 'object' || fonts === null) return {};

    return Object.fromEntries(Object.entries(fonts).filter(([script, font]) =>
        isFontScript(script) && typeof font === 'string' && isUsableFontName(font)));
}

function normalizeCitationSettings(settings: unknown): CitationSettings {
    const { bibliography, style, styleFiles } = (settings ?? {}) as Partial<Record<keyof CitationSettings, unknown>>;
    const files: unknown[] = Array.isArray(styleFiles) ? styleFiles : [];
    return {
        bibliography: typeof bibliography === 'string' ? bibliography : '',
        style: typeof style === 'string' ? style : '',
        styleFiles: [...new Set(files.filter((file): file is string => typeof file === 'string' && file !== ''))]
    };
}

function normalizePreviewSettings(
    settings?: Partial<PandocPreviewSettings> & OldPreviewSettings
): PandocPreviewSettings {
    const defaults = DEFAULT_PANDOC_EXPORT_SETTINGS.preview;
    const preview: PandocPreviewSettings = {
        debounceMs: normalizeDebounceMs(settings?.debounceMs ?? defaults.debounceMs)
    };
    if (settings?.removeOdtAddonFiles === true || hasOdtAddonFiles(settings?.odtAddon)) {
        preview.removeOdtAddonFiles = true;
    }

    return preview;
}

/** A failed installation can have left a part of the files. */
function hasOdtAddonFiles(addon: OldPreviewSettings['odtAddon']): boolean {
    if (typeof addon !== 'object' || addon === null) return false;
    return addon.status === 'installed' || addon.status === 'failed' || typeof addon.installPath === 'string';
}

function normalizeDebounceMs(value: number): number {
    if (!Number.isFinite(value)) return DEFAULT_PANDOC_EXPORT_SETTINGS.preview.debounceMs;
    return Math.max(250, Math.min(5000, Math.round(value)));
}
