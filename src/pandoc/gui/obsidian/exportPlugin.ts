import type { App, PluginManifest } from 'obsidian';

import type { PandocExtendedMarkdownSettings } from '../../../shared/types/settingsTypes';

/** What the export UI needs of the plugin. */
export interface PandocExportPlugin {
    app: App;
    manifest: PluginManifest;
    settings: Pick<PandocExtendedMarkdownSettings, 'pandocExport'>;
    saveSettings: () => Promise<void>;
}
