import type { PandocExtendedMarkdownSettings } from '../../shared/types/settingsTypes';

export type SettingsProvider =
    | PandocExtendedMarkdownSettings
    | (() => PandocExtendedMarkdownSettings);

export function resolveSettings(provider: SettingsProvider): PandocExtendedMarkdownSettings {
    return typeof provider === 'function' ? provider() : provider;
}
