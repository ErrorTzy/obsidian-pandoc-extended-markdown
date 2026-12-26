import {
    cloneDefaultProfiles,
    DEFAULT_PANDOC_EXPORT_SETTINGS
} from './defaultProfiles';
import { isUsableFontName } from '../pdf/fontNames';
import { isFontScript } from '../pdf/scripts';
import { migrateOutputActions, migrateProfileActions, updateBuiltInProfiles } from './profileUpdates';
import type { CitationSettings } from '../citations/citationPlan';
import type { RememberedFonts } from '../pdf/pdfFonts';
import type { OldOutputActions } from './profileUpdates';
import {
    AfterExport,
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
    const source: Partial<PandocExportSettings> & OldOutputActions = settings ?? {};

    return {
        enabled: source.enabled ?? DEFAULT_PANDOC_EXPORT_SETTINGS.enabled,
        pandocPath: source.pandocPath ?? DEFAULT_PANDOC_EXPORT_SETTINGS.pandocPath,
        defaultOutputFolderMode: normalizeFolderMode(source.defaultOutputFolderMode),
        customOutputFolder: source.customOutputFolder ?? '',
        env: { ...(source.env ?? {}) },
        profiles: normalizeProfiles(source),
        lastExportProfileId: source.lastExportProfileId,
        lastProfileIds: normalizeProfileIds(source.lastProfileIds),
        lastOutputFolder: source.lastOutputFolder,
        showOverwriteConfirmation: source.showOverwriteConfirmation ??
            DEFAULT_PANDOC_EXPORT_SETTINGS.showOverwriteConfirmation,
        afterExport: isAfterExport(source.afterExport) ?
            source.afterExport :
            migrateOutputActions(source) ?? DEFAULT_PANDOC_EXPORT_SETTINGS.afterExport,
        suggestRuntimeEnvVariables: source.suggestRuntimeEnvVariables ??
            DEFAULT_PANDOC_EXPORT_SETTINGS.suggestRuntimeEnvVariables,
        pdfFonts: normalizePdfFonts(source.pdfFonts),
        citations: normalizeCitationSettings(source.citations),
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

function normalizeProfiles(source: Partial<PandocExportSettings> & OldOutputActions): ExportProfile[] {
    const merged = new Map<string, ExportProfile>();
    for (const profile of source.profiles ?? []) {
        if (isValidProfile(profile)) merged.set(profile.id, migrateProfileActions(profile, source));
    }

    return merged.size > 0 ?
        updateBuiltInProfiles([...merged.values()], source.presetsVersion ?? 1) :
        cloneDefaultProfiles();
}

function normalizeProfileIds(ids: unknown): Record<string, string> {
    if (typeof ids !== 'object' || ids === null) return {};
    return Object.fromEntries(Object.entries(ids).filter(([, id]) => typeof id === 'string'));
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
