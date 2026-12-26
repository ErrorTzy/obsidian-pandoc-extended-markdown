import {
    cloneDefaultProfiles,
    DEFAULT_PANDOC_EXPORT_SETTINGS
} from './defaultProfiles';
import { isUsableFontName } from '../pdf/fontNames';
import { isFontScript } from '../pdf/scripts';
import { updateBuiltInProfile } from './profileUpdates';
import type { RememberedFonts } from '../pdf/pdfFonts';
import {
    ExportProfile,
    OdtPreviewAddonInstallStatus,
    OdtPreviewAddonSettings,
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

const ODT_ADDON_STATUSES = new Set<OdtPreviewAddonInstallStatus>([
    'not-installed',
    'installed',
    'failed'
]);

export function normalizePandocExportSettings(
    settings?: Partial<PandocExportSettings>
): PandocExportSettings {
    const source = settings ?? {};
    const profiles = normalizeProfiles(source.profiles)
        .map(profile => updateBuiltInProfile(profile, source.presetsVersion ?? 1));

    return {
        enabled: source.enabled ?? DEFAULT_PANDOC_EXPORT_SETTINGS.enabled,
        pandocPath: source.pandocPath ?? DEFAULT_PANDOC_EXPORT_SETTINGS.pandocPath,
        defaultOutputFolderMode: normalizeFolderMode(source.defaultOutputFolderMode),
        customOutputFolder: source.customOutputFolder ?? '',
        env: { ...(source.env ?? {}) },
        profiles,
        lastExportProfileId: source.lastExportProfileId,
        lastOutputFolder: source.lastOutputFolder,
        showOverwriteConfirmation: source.showOverwriteConfirmation ??
            DEFAULT_PANDOC_EXPORT_SETTINGS.showOverwriteConfirmation,
        openOutputFile: source.openOutputFile ?? DEFAULT_PANDOC_EXPORT_SETTINGS.openOutputFile,
        revealOutputFile: source.revealOutputFile ?? DEFAULT_PANDOC_EXPORT_SETTINGS.revealOutputFile,
        suggestRuntimeEnvVariables: source.suggestRuntimeEnvVariables ??
            DEFAULT_PANDOC_EXPORT_SETTINGS.suggestRuntimeEnvVariables,
        pdfFonts: normalizePdfFonts(source.pdfFonts),
        presetsVersion: DEFAULT_PANDOC_EXPORT_SETTINGS.presetsVersion,
        preview: normalizePreviewSettings(source.preview)
    };
}

function normalizeFolderMode(mode?: PandocOutputFolderMode): PandocOutputFolderMode {
    if (mode && OUTPUT_FOLDER_MODES.has(mode)) {
        return mode;
    }

    return DEFAULT_PANDOC_EXPORT_SETTINGS.defaultOutputFolderMode;
}

function normalizeProfiles(profiles?: ExportProfile[]): ExportProfile[] {
    const defaults = cloneDefaultProfiles();
    if (!profiles || profiles.length === 0) {
        return defaults;
    }

    const merged = new Map<string, ExportProfile>();

    for (const profile of profiles) {
        if (isValidProfile(profile)) {
            merged.set(profile.id, { ...profile });
        }
    }

    return merged.size > 0 ? Array.from(merged.values()) : defaults;
}

/** Drops what is no name of a font, as it goes into the source for LaTeX. */
function normalizePdfFonts(fonts: unknown): RememberedFonts {
    if (typeof fonts !== 'object' || fonts === null) return {};

    return Object.fromEntries(Object.entries(fonts).filter(([script, font]) =>
        isFontScript(script) && typeof font === 'string' && isUsableFontName(font)));
}

function isValidProfile(profile: ExportProfile | undefined): profile is ExportProfile {
    return Boolean(profile?.id && profile.name && profile.extension && profile.type);
}

function normalizePreviewSettings(settings?: Partial<PandocPreviewSettings>): PandocPreviewSettings {
    const defaults = DEFAULT_PANDOC_EXPORT_SETTINGS.preview;
    return {
        debounceMs: normalizeDebounceMs(settings?.debounceMs ?? defaults.debounceMs),
        odtAddon: normalizeOdtAddonSettings(settings?.odtAddon)
    };
}

function normalizeOdtAddonSettings(settings?: Partial<OdtPreviewAddonSettings>): OdtPreviewAddonSettings {
    const defaults = DEFAULT_PANDOC_EXPORT_SETTINGS.preview.odtAddon;
    const status = settings?.status && ODT_ADDON_STATUSES.has(settings.status) ?
        settings.status :
        defaults.status;

    return {
        enabled: settings?.enabled ?? defaults.enabled,
        status,
        version: settings?.version,
        checksum: settings?.checksum,
        installPath: settings?.installPath,
        lastError: settings?.lastError
    };
}

function normalizeDebounceMs(value: number): number {
    if (!Number.isFinite(value)) return DEFAULT_PANDOC_EXPORT_SETTINGS.preview.debounceMs;
    return Math.max(250, Math.min(5000, Math.round(value)));
}
