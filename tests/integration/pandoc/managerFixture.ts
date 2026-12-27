import { cpSync, existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import type { App, PluginManifest } from 'obsidian';

import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { PandocExportManager } from '../../../src/pandoc/gui/obsidian/PandocExportManager';
import { createPandocDependencies } from '../../../src/pandoc/obsidianDependencies';
import type { PandocExportSettings } from '../../../src/pandoc/core/export/types';
import type { PandocExportPlugin } from '../../../src/pandoc/gui/obsidian/exportPlugin';

const ROOT = resolve(__dirname, '../../..');

/** The folder of the plugin in the vault of a spec. */
export const PLUGIN_DIR = '.obsidian/plugins/pem';

export interface RealPluginOptions {
    /** The properties of the note, as Obsidian has read them. */
    properties?: Record<string, unknown>;
    settings?: Partial<PandocExportSettings>;
}

/**
 * Copies what Pandoc reads in the folder of the plugin from the repository. The plugin cannot write
 * these files in Jest, where the import of a Lua filter is a mock text.
 */
export function copyPluginFiles(vaultDir: string, ...folders: Array<'lua_filter' | 'csl'>): void {
    for (const folder of folders) {
        cpSync(join(ROOT, folder), join(vaultDir, PLUGIN_DIR, folder), { recursive: true });
    }
}

/** A manager which runs the real Pandoc on the files of a folder, without a window of Obsidian. */
export function createRealManager(vaultDir: string, options?: RealPluginOptions): PandocExportManager {
    return new PandocExportManager(createRealPlugin(vaultDir, options), createPandocDependencies());
}

/** The export is on, and it replaces files without a question, which needs a window. */
export function createRealPlugin(vaultDir: string, { properties, settings }: RealPluginOptions = {}): PandocExportPlugin {
    const pandocExport = normalizePandocExportSettings({
        enabled: true, afterExport: 'message', showOverwriteConfirmation: false, ...settings
    });

    return {
        app: createApp(vaultDir, properties),
        manifest: { id: 'pem', dir: PLUGIN_DIR } as PluginManifest,
        settings: { pandocExport },
        saveSettings: async () => undefined
    };
}

function createApp(vaultDir: string, properties?: Record<string, unknown>): App {
    const fullPath = (path: string) => join(vaultDir, path);

    return {
        vault: {
            configDir: '.obsidian',
            config: { attachmentFolderPath: '/' },
            getFiles: () => [],
            adapter: {
                getBasePath: () => vaultDir,
                getFullPath: fullPath,
                exists: async (path: string) => existsSync(fullPath(path)),
                read: async (path: string) => readFileSync(fullPath(path), 'utf8'),
                // The plugin writes its Lua filters and citation styles at the first export. Those of
                // Jest are not the real ones, so the specs keep the copies of `copyPluginFiles`.
                write: async () => undefined,
                mkdir: async () => undefined
            }
        },
        metadataCache: {
            getCache: () => ({ frontmatter: properties }),
            getFirstLinkpathDest: () => null
        }
    } as unknown as App;
}
